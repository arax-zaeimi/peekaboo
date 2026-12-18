import type { EntryType } from '../../src/shared/care';

/** The colour of each kind of record, as in the web app. */
export const tones: Record<EntryType, string> = {
  feed: '#d98a2b', pump: '#cf5aa0', sleep: '#6a5bd0', diaper: '#1f9aa3', growth: '#3a9a5b',
  temp: '#d9534f', med: '#d9534f', milestone: '#b89a1e', vaccine: '#d9534f', note: '#6f7480',
  meal: '#d98a2b', water: '#cf5aa0', potty: '#1f9aa3', walk: '#3a9a5b', symptom: '#d9534f',
  weight: '#3a9a5b', shot: '#d9534f', vet: '#d9534f', groom: '#b89a1e',
};
