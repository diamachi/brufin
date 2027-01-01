"""Exercise the sync handler against disposable SQLite files, without opening a port."""
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from server import app


class SnapshotTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        config = patch.multiple(app, DATA_DIR=root, DB_PATH=root / 'test.sqlite3', API_TOKEN='test-only')
        config.start()
        self.addCleanup(config.stop)
        app.initialize_db()
        self.data = {name: [] for name in app.COLLECTIONS}
        self.data.update(monthlyTarget=500, expenseCategories=['Food'], incomeCategories=['Salary'])

    def post(self, revision=0, key='first'):
        handler = object.__new__(app.BruFinHandler)
        handler.path = '/api/state'
        payload = json.dumps(dict(baseRevision=revision, mutationId=key, data=self.data)).encode()
        handler.headers = {'Authorization': 'Bearer test-only', 'Content-Length': str(len(payload))}
        handler.rfile = io.BytesIO(payload)
        with patch.object(app, 'json_response') as reply:
            handler.do_POST()
            return reply.call_args.args[1:]

    def test_older_client_preserves_planning_records(self):
        goal = dict(kind='goal', id='goal:1', name='Emergency', target=5000, saved=50)
        self.data['plans'] = [goal]
        self.assertEqual(self.post()[0], 200)
        del self.data['plans']
        self.data['monthlyTarget'] = 600
        status, state = self.post(1, 'older')
        self.assertEqual(status, 200)
        self.assertTrue(state['supportsPlans'])
        self.assertEqual(state['data']['plans'], [goal])
        self.data['plans'] = [dict(goal, saved=-1)]
        self.assertEqual(self.post(2, 'invalid')[0], 400)
        self.data['plans'] = []
        self.assertEqual(self.post(2, 'remove')[1]['data']['plans'], [])

    def test_private_state_and_disabled_setup(self):
        handler = object.__new__(app.BruFinHandler)
        handler.headers = {}
        with patch.object(app, 'json_response') as reply, patch.object(app, 'ALLOW_FIRST_RUN_PAIRING', False):
            handler.path = '/api/state'
            handler.do_GET()
            self.assertEqual(reply.call_args.args[1], 401)
            handler.path = '/api/bootstrap/claim'
            handler.do_POST()
            self.assertEqual(reply.call_args.args[1], 403)

    def test_revisions_and_retries(self):
        status, state = self.post()
        self.assertEqual(status, 200)
        self.assertEqual(state['data'], self.data)
        self.assertTrue(self.post()[1]['duplicate'])
        self.assertEqual(self.post(key='stale')[0], 409)
        self.data['monthlyTarget'] = 123
        self.assertEqual(self.post(1, 'new')[1]['revision'], 2)

    def test_bad_updates_leave_previous_state_intact(self):
        self.post()
        self.data['monthlyTarget'] = 0
        self.assertEqual(self.post(1, 'zero')[0], 400)
        self.data.update(monthlyTarget=500, expenseCategories=['Rent', 'Rent'])
        self.assertEqual(self.post(1, 'duplicates')[0], 400)
        self.assertEqual(self.post()[0], 400)
        with app.closing(app.connect_db()) as db:
            self.assertEqual(app.read_state(db)['revision'], 1)

    def test_rejects_invalid_financial_fields(self):
        self.post()
        for key, record in (
            ('transactions', {'id': 't', 'amount': -3}),
            ('loans', {'id': 'l', 'name': 'Loan', 'monthlyPayment': 0}),
            ('investments', {'id': 'i', 'name': 'Stock', 'type': 'stock', 'investedAmount': -100}),
            ('monthlyBalances', {'id': 'b', 'month': '2026-13', 'startBalance': 0, 'endBalance': 0}),
        ):
            self.data[key] = [record]
            self.assertEqual(self.post(1, key)[0], 400)
            self.data[key] = []
        self.assertEqual(self.post(1, 'valid')[1]['revision'], 2)

    def test_readback_failure_rolls_back_revision_and_records(self):
        self.post()
        self.data['paymentMethods'] = [{'id': 'upi', 'name': 'UPI'}]
        with patch.object(app, 'write_records', return_value=None):
            self.assertEqual(self.post(1, 'incomplete')[0], 500)
        with app.closing(app.connect_db()) as db:
            state = app.read_state(db)
        self.assertEqual(state['revision'], 1)
        self.assertEqual(state['data']['paymentMethods'], [])
        self.assertEqual(self.post(1, 'incomplete')[0], 200)

    def call_api(self, path, method="GET", token="test-only", payload=None, client=None, platform="web"):
        handler = object.__new__(app.BruFinHandler)
        handler.path = path
        handler.headers = {"Authorization": "Bearer " + token} if token else {}
        if client:
            handler.headers.update({"X-BruFin-Client-Id": client, "X-BruFin-Platform": platform})
        if payload is not None:
            body = json.dumps(payload).encode()
            handler.headers["Content-Length"] = str(len(body))
            handler.rfile = io.BytesIO(body)
        with patch.object(app, "json_response") as reply:
            (handler.do_GET if method == "GET" else handler.do_POST)()
            return reply.call_args.args[1:]

    def test_three_clients_share_transactions_and_pairing_codes_are_single_use(self):
        for client, platform in (("phone-android", "android"), ("phone-ios", "ios"), ("laptop", "web")):
            self.assertEqual(self.call_api("/api/pairing", "POST", token="")[0], 401)
            status, invitation = self.call_api("/api/pairing", "POST")
            self.assertEqual(status, 200)
            status, credentials = self.call_api("/api/pairing/exchange", "POST", token="", payload={"code": invitation["code"]})
            self.assertEqual(status, 200)
            self.assertEqual(credentials["token"], "test-only")
            self.assertEqual(self.call_api("/api/pairing/exchange", "POST", token="", payload={"code": invitation["code"]})[0], 401)
            self.assertEqual(self.call_api("/api/state", client=client, platform=platform)[0], 200)

        def transaction(id):
            return dict(id=id, amount=50, type="Expense", category="Food", paymentMode="Cash",
                        description=id, date="2027-01-01")

        self.data["transactions"] = [transaction("android")]
        self.assertEqual(self.call_api("/api/state", "POST", payload=dict(baseRevision=0, mutationId="a", data=self.data), client="phone-android", platform="android")[0], 200)
        _, state = self.call_api("/api/state", client="phone-ios", platform="ios")
        self.assertEqual(state["data"]["transactions"], self.data["transactions"])
        self.data["transactions"].append(transaction("iphone"))
        self.assertEqual(self.call_api("/api/state", "POST", payload=dict(baseRevision=0, mutationId="b", data=self.data), client="phone-ios", platform="ios")[0], 409)
        self.assertEqual(self.call_api("/api/state", "POST", payload=dict(baseRevision=state["revision"], mutationId="b", data=self.data), client="phone-ios", platform="ios")[0], 200)
        _, state = self.call_api("/api/state", client="laptop")
        self.assertEqual({row["id"] for row in state["data"]["transactions"]}, {"android", "iphone"})
        _, devices = self.call_api("/api/devices")
        self.assertEqual({d["platform"] for d in devices["devices"]}, {"android", "ios", "web"})
        self.assertEqual(self.call_api("/api/devices", token="")[0], 401)

    def test_server_and_web_modes_keep_dashboard_and_console_available(self):
        web = app.DATA_DIR / "web"
        console = app.DATA_DIR / "console"
        for folder, body in ((web, "Finance app"), (console, "Sync console")):
            folder.mkdir()
            (folder / "index.html").write_text(body, encoding="utf-8")
        handler = object.__new__(app.BruFinHandler)
        handler.send_response = Mock()
        handler.send_header = Mock()
        handler.end_headers = Mock()
        handler.send_error = Mock()
        with patch.multiple(app, MODE="server", WEB_DIR=web, CONSOLE_DIR=console):
            handler.wfile = io.BytesIO()
            handler.serve_ui("/")
            self.assertEqual(handler.wfile.getvalue(), b"Finance app")
            handler.wfile = io.BytesIO()
            handler.serve_ui("/server/")
            self.assertEqual(handler.wfile.getvalue(), b"Sync console")
            handler.wfile = io.BytesIO()
            handler.serve_ui("/assets/web.js")
            self.assertEqual(handler.wfile.getvalue(), b"Finance app")
            handler.serve_ui("/server/../web/index.html")
            status, health = self.call_api("/api/health", token="")
            self.assertEqual(status, 200)
            self.assertEqual(health["mode"], "server")
            self.assertEqual(health["version"], app.VERSION)
        with patch.multiple(app, MODE="web", WEB_DIR=web, CONSOLE_DIR=console):
            handler.wfile = io.BytesIO()
            handler.serve_ui("/")
            self.assertEqual(handler.wfile.getvalue(), b"Finance app")
            handler.wfile = io.BytesIO()
            handler.serve_ui("/server/")
            self.assertEqual(handler.wfile.getvalue(), b"Sync console")
