"""Offline init contract checks. Actual MySQL validation remains mandatory."""
import os
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[2]

class InitTests(unittest.TestCase):
    def run_init(self, database='shadecraft_test'):
        env = os.environ.copy()
        env.update(MYSQL_DATABASE=database,
                   INVENTORY_DB_PASSWORD="synthetic'\\inventory",
                   ORDERS_DB_PASSWORD="synthetic'\\orders")
        return subprocess.run(
            ['bash', '-ec', 'docker_process_sql() { cat; }; source database/init.sh'],
            cwd=ROOT, env=env, text=True, capture_output=True)

    def test_schema_seed_and_quoted_grants(self):
        result = self.run_init()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.count('CREATE TABLE '), 7)
        self.assertIn("SET SESSION sql_mode = 'NO_BACKSLASH_ESCAPES'", result.stdout)
        self.assertIn("IDENTIFIED BY 'synthetic''\\inventory'", result.stdout)
        self.assertIn("IDENTIFIED BY 'synthetic''\\orders'", result.stdout)
        self.assertIn('GRANT UPDATE (available_quantity)', result.stdout)
        self.assertNotIn('GRANT ALL', result.stdout)
        self.assertNotIn('INSERT INTO orders', result.stdout)

    def test_unsafe_database_identifier_rejected(self):
        result = self.run_init('bad`;DROP DATABASE demo;--')
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, '')

    def test_entrypoint_will_source_script(self):
        self.assertFalse(os.stat(ROOT / 'database/init.sh').st_mode & 0o111)

if __name__ == '__main__':
    unittest.main()
