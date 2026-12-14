import random,unittest
import loop as l

def do(s,a,k):
    l.change(s,a,k,'simulation')
def finish(s,k):
    for a in ['start','submit','accept']: do(s,a,k)
class Board(unittest.TestCase):
    def test_order(self):
        for seed in range(100):
            rng=random.Random(seed)
            s=l.initial()
            self.assertEqual(l.ready(s),['A01'])
            finish(s,'A01')
            self.assertEqual(l.ready(s),['A02','A04','B01','C01','B03'])
            for _ in range(23):
                for k in l.ready(s): do(s,'start',k)
                active=[k for k in s if s[k]['status']=='running']
                self.assertTrue(active)
                self.assertLessEqual(len(active),5)
                self.assertEqual(len({l.TASKS[k][0] for k in active}),len(active))
                k=rng.choice(active)
                do(s,'submit',k)
                do(s,'accept',k)
            self.assertEqual(sum(t['status']=='verified' for t in s.values()),24)
        do(s,'reopen','C04')
        for k in ['C04','C05','D04','D05','E01','E02','E03','E04','E05']:
            self.assertEqual(s[k]['status'],'pending')
        self.assertEqual(s['B04']['status'],'verified')
    def test_block(self):
        s=l.initial()
        with self.assertRaises(ValueError): do(s,'start','B01')
        finish(s,'A01')
        for _ in range(3):
            do(s,'start','A02')
            with self.assertRaises(ValueError): do(s,'accept','A02')
            do(s,'fail','A02')
        self.assertEqual(s['A02']['status'],'blocked')
        self.assertIn('B01',l.ready(s))
        do(s,'resume','A02')
        finish(s,'A02')
        do(s,'block','A04')
        self.assertNotIn('A04',l.ready(s))
if __name__=='__main__': unittest.main()
