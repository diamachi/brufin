"""Exercise the sync handler against disposable SQLite files, without opening a port."""
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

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
