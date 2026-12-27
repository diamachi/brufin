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
