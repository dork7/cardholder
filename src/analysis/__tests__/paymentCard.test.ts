import { analyzeText } from '../analyze';
import { cardNetwork, luhnValid, maskedNumber, paymentExpiry, paymentTitle } from '../paymentCard';
import { OcrLine } from '../types';
import { documentKey } from '../documentKey';
import { findDuplicate } from '../../cards/duplicates';
import { filterCards } from '../../cards/listing';
import { fields, frontImage, makeCard } from '../../../test/fixtures';
import { applyAnalysis, applyReadText, editField, editPaymentField, formFor } from '../../cards/editForm';
import { validateCardFields } from '../../cards/validate';

const lines = (...texts: string[]): OcrLine[] => texts.map((text, i) => ({ text, confidence: 0.99, box: { x: 0, y: i * .1, width: .8, height: .05 } }));

test('reads a valid number, issuer, name and labelled month end without retaining OCR text', () => {
  const result = analyzeText({ lines: lines('HSBC', 'VISA PLATINUM', '4042 0000 0000 0614', 'VALID THRU 02/32', 'HELVETIA SCHWEIZER', 'CVV 123') }, '2026-12-07');
  expect(result.paymentCard?.number.value).toBe('4042000000000614');
  expect(result.paymentCard?.network?.value).toBe('Visa');
  expect(result.paymentCard?.cardholder?.value).toBe('HELVETIA SCHWEIZER');
  expect(result.paymentCard?.bank?.value).toBe('HSBC');
  expect(result.expiresOn?.value).toBe('2032-02-29');
  expect(result.text).toBe('');
  expect(result.documentKey).toBe(documentKey('PAN:4042000000000614'));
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
  expect(result.paymentCard?.network?.value).toBe('UnionPay');
});

test.each([
  ['4111111111111111', 'Visa'], ['5555555555554444', 'Mastercard'],
  ['2221000000000000', 'Mastercard'], ['2720000000000000', 'Mastercard'],
  ['378282246310005', 'American Express'], ['6011000000000004', 'Discover'],
  ['6500000000000000', 'Discover'], ['3530111333300000', 'JCB'], ['6200000000000000', 'UnionPay'],
])('network prefix %s is %s', (number, network) => {
  expect(cardNetwork(number)).toBe(network);
});

test('unlabelled expiry is lower confidence, and masking never shows the middle digits', () => {
  expect(paymentExpiry(lines('02/32'))).toEqual({ value: '2032-02-29', confidence: .7 });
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

test('the payment suggestion fills the form and drops scanned CVV text', () => {
  const analysis = analyzeText({ lines: lines('HSBC', 'VISA', '4042 0000 0000 0614', 'VALID THRU 02/32', 'HELVETIA SCHWEIZER', 'CVV 123') }, '2026-12-07');
  const form = applyReadText(applyAnalysis(formFor(null), analysis, 'front'), 'front', 'CVV 123');
  expect(form.draft.paymentCard).toMatchObject({ number: '4042000000000614', network: 'Visa', cardholder: 'HELVETIA SCHWEIZER', bank: 'HSBC' });
  expect(form.draft.expiresOn).toBe('2032-02-29');
  expect(form.draft.readText).toBeNull();
  expect(validateCardFields({ ...form.draft, paymentCard: { ...form.draft.paymentCard!, number: '4042000000000610' } }).ok).toBe(false);
});

test('replacing a payment photo replaces its suggested number and duplicate key', () => {
  const oldRead = analyzeText({ lines: lines('HSBC', '4042 0000 0000 0614', 'VALID THRU 02/32') }, '2026-12-07');
  const newRead = analyzeText({ lines: lines('ADCB', '4111 1111 1111 1111', 'VALID THRU 03/31') }, '2026-12-07');
  let form = editField(formFor(null), { front: frontImage('old') });
  form = applyAnalysis(form, oldRead, 'front');
  const oldKey = form.draft.documentKey;
  form = editField(form, { front: frontImage('new') });
  expect(form.draft.paymentCard?.number).toBe('');
  expect(form.draft.documentKey).toBeNull();
  form = applyAnalysis(form, newRead, 'front');
  expect(form.draft.paymentCard).toMatchObject({ number: '4111111111111111', network: 'Visa', bank: 'ADCB' });
  expect(form.draft.expiresOn).toBe('2031-03-31');
  expect(form.draft.documentKey).toBe(documentKey('PAN:4111111111111111'));
  expect(form.draft.documentKey).not.toBe(oldKey);
  const oldCard = makeCard({ id: 'old', name: 'HSBC · Visa · 0614', documentKey: oldKey });
  expect(findDuplicate(fields({ name: form.draft.name, documentKey: form.draft.documentKey }), [oldCard])).toBeNull();
});

test('replacing a saved payment photo does not retain the saved card number or hash', () => {
  const saved = makeCard({ name: 'HSBC · Visa · 0614', paymentCard: {
    number: '4042000000000614', network: 'Visa', bank: 'HSBC', cardholder: '', currency: '',
  }, documentKey: documentKey('PAN:4042000000000614') });
  const replacement = analyzeText({ lines: lines('ADCB', '4111 1111 1111 1111') }, '2026-12-07');
  let form = editField(formFor(saved), { front: frontImage('new') });
  expect(form.draft.documentKey).toBeNull();
  form = applyAnalysis(form, replacement, 'front');
  expect(form.draft.paymentCard?.number).toBe('4111111111111111');
  expect(form.draft.documentKey).toBe(documentKey('PAN:4111111111111111'));
});

test('replacing a photo preserves payment fields explicitly edited by the user', () => {
  const read = analyzeText({ lines: lines('HSBC', '4042 0000 0000 0614') }, '2026-12-07');
  const replacement = analyzeText({ lines: lines('ADCB', '4111 1111 1111 1111') }, '2026-12-07');
  let form = editField(formFor(null), { front: frontImage('old') });
  form = applyAnalysis(form, read, 'front');
  form = editPaymentField(form, { number: '5555555555554444', bank: 'My Bank', currency: 'EUR' });
  form = editField(form, { front: frontImage('new') });
  form = applyAnalysis(form, replacement, 'front');
  expect(form.draft.paymentCard).toMatchObject({ number: '5555555555554444', network: 'Mastercard', bank: 'My Bank', currency: 'EUR' });
  expect(form.draft.documentKey).toBe(documentKey('PAN:5555555555554444'));
});
