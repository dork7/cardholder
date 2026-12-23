import { analyzeText } from '../analyze';
import { cardNetwork, luhnValid, maskedNumber, paymentTitle } from '../paymentCard';
import { OcrLine } from '../types';
import { documentKey } from '../documentKey';
import { findDuplicate } from '../../cards/duplicates';
import { filterCards } from '../../cards/listing';
import { fields, frontImage, makeCard } from '../../../test/fixtures';
import { applyAnalysis, applyReadText, confirmPaymentNumber, editField, formFor, pendingPaymentNumber } from '../../cards/editForm';
import { validateCardFields } from '../../cards/validate';

const lines = (...texts: string[]): OcrLine[] => texts.map((text, i) => ({ text, confidence: 0.99, box: { x: 0, y: i * .1, width: .8, height: .05 } }));

test('returns only a valid number without payment details, a duplicate key or OCR text', () => {
  const result = analyzeText({ lines: lines('HSBC', 'VISA PLATINUM', '4042 0000 0000 0614', 'VALID THRU 02/32', 'HELVETIA SCHWEIZER', 'CVV 123') }, '2026-12-07');
  expect(result).toEqual({ paymentCard: { number: { value: '4042000000000614', confidence: .98 } }, text: '' });
});

test('rejects Luhn failures and OCR letters substituted for digits', () => {
  expect(luhnValid('4111111111111112')).toBe(false);
  expect(analyzeText({ lines: lines('4111 1111 1111 1112', '4111 1111 1111 111O') }, '2026-12-07').paymentCard).toBeUndefined();
});

test('does not join a nearby security code to the card number', () => {
  const result = analyzeText({ lines: lines('4042 0000 0000 0614 123') }, '2026-12-07');
  expect(result.paymentCard?.number.value).toBe('4042000000000614');
  expect(result.text).toBe('');
});

test('does not keep a labelled security code in ordinary OCR text', () => {
  expect(analyzeText({ lines: lines('MEMBERSHIP', 'CVV 123', 'JOHN SMITH') }, '2026-12-07').text)
    .toBe('MEMBERSHIP\nJOHN SMITH');
});

test('accepts a Luhn-valid 19-digit number printed in groups', () => {
  const result = analyzeText({ lines: lines('6200 0000 0000 0000 000') }, '2026-12-07');
  expect(result.paymentCard?.number.value).toBe('6200000000000000000');
});

test.each([
  ['4111111111111111', 'Visa'], ['5555555555554444', 'Mastercard'],
  ['2221000000000000', 'Mastercard'], ['2720000000000000', 'Mastercard'],
  ['378282246310005', 'American Express'], ['6011000000000004', 'Discover'],
  ['6500000000000000', 'Discover'], ['3530111333300000', 'JCB'], ['6200000000000000', 'UnionPay'],
])('network prefix %s is %s', (number, network) => {
  expect(cardNetwork(number)).toBe(network);
});

test('masking never shows the middle digits', () => {
  expect(maskedNumber('4042000000000610')).toBe('4042 •••• •••• 0610');
  expect(paymentTitle({ bank: 'HSBC', network: 'Visa', currency: 'EUR', number: '4042000000000610' })).toBe('HSBC · Visa · EUR · 0610');
});

test('duplicates use the full number hash and search only matches last four', () => {
  const paymentCard = { number: '4111111111111111', network: 'Visa', bank: '', currency: '', cardholder: '' };
  const key = documentKey(`PAN:${paymentCard.number}`);
  const saved = makeCard({ id: 'saved', name: 'Visa · 1111', paymentCard, documentKey: key, readText: null });
  expect(findDuplicate(fields({ name: 'Different', documentKey: key, paymentCard }), [saved])?.id).toBe('saved');
  expect(documentKey('PAN:4111111111111112')).not.toBe(key);
  expect(filterCards([saved], { query: '1111', tag: null })).toHaveLength(1);
  expect(filterCards([saved], { query: '4111111111111111', tag: null })).toHaveLength(0);
});

const scan = analyzeText({ lines: lines('HSBC', '4042 0000 0000 0614', 'VALID THRU 02/32') }, '2026-12-07');

test('only confirmation puts the number and duplicate key into the draft', () => {
  const form = applyReadText(applyAnalysis(formFor(null), scan, 'front'), 'front', 'CVV 123');
  expect(form.draft.paymentCard).toBeUndefined();
  expect(form.draft.documentKey).toBeNull();
  expect(form.draft.readText).toBeNull();
  const draft = confirmPaymentNumber(form.draft, pendingPaymentNumber(form)!);
  expect(draft.paymentCard).toEqual({ number: '4042000000000614' });
  expect(draft.documentKey).toBe(documentKey('PAN:4042000000000614'));
  expect(validateCardFields({ ...draft, paymentCard: { number: '4042000000000610' } }).ok).toBe(false);
});

test('replacing or removing the detected side drops its pending number', () => {
  let form = applyAnalysis(formFor(null), scan, 'back');
  form = editField(form, { back: null, removeBack: true });
  expect(pendingPaymentNumber(form)).toBeUndefined();
  form = applyAnalysis(form, scan, 'front');
  form = editField(form, { front: frontImage('new') });
  expect(pendingPaymentNumber(form)).toBeUndefined();
  expect(form.draft.documentKey).toBeNull();
});

test.each([true, false])('discards suggestions and OCR from both sides, payment read first: %s', (first) => {
  const other = { name: { value: 'Jane', confidence: .9 }, expiresOn: { value: '2030-01-01', confidence: .8 } };
  let form = formFor(null);
  for (const side of (first ? ['front', 'back'] : ['back', 'front']) as ('front' | 'back')[]) {
    form = applyReadText(applyAnalysis(form, side === 'front' ? scan : other, side), side, 'private text');
  }
  expect(form.draft).toMatchObject({ name: '', expiresOn: null, readText: null });
});

test('rescanning a saved card keeps its legacy details until an explicit replacement', () => {
  const paymentCard = { number: '4042000000000614', network: 'Visa', bank: 'HSBC', cardholder: 'Sara', currency: 'AED' };
  const saved = makeCard({ paymentCard, expiresOn: '2031-03-31' });
  const form = applyAnalysis(editField(formFor(saved), { front: frontImage('new') }), scan, 'front');
  expect(confirmPaymentNumber(form.draft, paymentCard.number)).toMatchObject({ paymentCard, expiresOn: saved.expiresOn });
  expect(confirmPaymentNumber(form.draft, '4111111111111111')).toMatchObject({ expiresOn: null });
  expect(form.draft.paymentCard).toEqual(paymentCard);
});
