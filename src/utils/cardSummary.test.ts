import { expect, it } from 'vitest';
import { cardSummary } from './cardSummary';
import { validateData } from './validateData';
const card = { id:'one', shortName:'Everyday', previousNames:['Old'], name:'Credit Card - Everyday',
  bank:'Bank', last4:'0000', limit:10000, statementDay:31, dueDay:8 };
const purchase = { id:'purchase', type:'Expense' as const, category:'Food', description:'Lunch',
  paymentMode:'Credit Card - Old', date:'2028-02-29', amount:450 };

it('counts a renamed archived card once, clamps February and tracks the separate March due day', () => {
  const cards = [{...card, archived:true}, {...card, id:'two', name:'Credit Card - Other', shortName:'Other', previousNames:[]}];
  const rows = [purchase, {...purchase,id:'next',date:'2028-03-01',amount:50}];
  const [a,b] = cardSummary(cards,rows,[], '2028-03-02');
  expect(a).toMatchObject({billed:450, unbilled:50, outstanding:450, utilization:5, dueDate:'2028-03-08'});
  expect(b.billed).toBe(0);
  expect(cardSummary(cards,rows.slice(1),[], '2028-03-02')[0]).toMatchObject({billed:0, unbilled:50});
  expect(validateData({creditCards:cards})).toEqual({creditCards:cards});
  expect(() => validateData({creditCards:[{...card,dueDay:32}]})).toThrow();
});
