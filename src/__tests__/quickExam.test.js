import { describe, it, expect } from 'vitest';
import { parseQuickEntry } from '../features/tasks/quickParse';

// Monday, 9 Nov 2026, 10:00
const NOW = new Date(2026, 10, 9, 10, 0);
const SUBJECTS = [{ id: 1, name: 'Mathe' }, { id: 2, name: 'Chemie' }, { id: 3, name: 'maths' }];
const parse = (text, subjects = SUBJECTS) => parseQuickEntry(text, NOW, { subjects });

describe('quick entry: an exam of a subject on a day', () => {
    it('reads the examples without the AI, a day without a year as the next one', () => {
        expect(parse('Mathe Klausur 12.2')).toMatchObject({ kind: 'exam', name: 'Mathe Klausur', exam: { subject: 'Mathe' }, due: '2027-02-12' });
        expect(parse('Bio Test am 3.3.')).toMatchObject({ kind: 'exam', name: 'Bio Test', exam: { subject: 'Bio' }, due: '2027-03-03' });
        expect(parse('exam maths 12 Feb')).toMatchObject({ kind: 'exam', name: 'exam maths', exam: { subject: 'maths' }, due: '2027-02-12' });
    });

    it('other words and spellings of the day', () => {
        expect(parse('Englisch Klassenarbeit 20.11.')).toMatchObject({ kind: 'exam', exam: { subject: 'Englisch' }, due: '2026-11-20' });
        expect(parse('Prüfung Chemie am 5. März')).toMatchObject({ kind: 'exam', exam: { subject: 'Chemie' }, due: '2027-03-05' });
        expect(parse('History exam on March 4th')).toMatchObject({ kind: 'exam', exam: { subject: 'History' }, due: '2027-03-04' });
        expect(parse('Physik Klausur 12.2.2028')).toMatchObject({ kind: 'exam', due: '2028-02-12' });
    });

    it('after the exam word only one of my subjects counts, a verb leaves the line a task', () => {
        expect(parse('Klausur Mathe 12.2')).toMatchObject({ kind: 'exam', name: 'Klausur Mathe', exam: { subject: 'Mathe' }, due: '2027-02-12' });
        expect(parse('Klausur Mathe 12.2', []).kind).toBe('task');
        expect(parse('exam maths 12 Feb', []).kind).toBe('task');
        for (const line of ['Klausur schreiben am 3.3.', 'Test schreiben 12.2', 'Prüfung anmelden 12.2', 'Klausur korrigieren 12.2.', 'exam prep 12 Feb']) {
            expect(parse(line).kind, line).toBe('task');
        }
        // the subject first stays as it was, mine or not
        expect(parse('Bio Test am 3.3.', [])).toMatchObject({ kind: 'exam', exam: { subject: 'Bio' } });
    });

    it('the date is found for the form like any other', () => {
        expect(parse('Mathe Klausur 12.2').found).toEqual([{ kind: 'due', text: '12.2' }]);
    });

    it('leaves everything else as it was', () => {
        expect(parse('Klausur 20.11. 8:00 - 10:00')).toMatchObject({ kind: 'event', due: '2026-11-20' });
        expect(parse('Mathe lernen für Klausur 12.2.')).toMatchObject({ kind: 'task', due: '2027-02-12' });
        expect(parse('Mathe Klausur 31.2').kind).toBe('task');
        expect(parse('Kapitel 3.2 lesen').kind).toBe('task');
        expect(parse('Mathe Klausur').kind).toBe('task');
    });
});
