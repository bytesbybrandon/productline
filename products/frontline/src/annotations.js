// The @front annotations as data, which front.js reads and an editor can offer (spec 079, "An extension's annotations"). This file imports nothing.
// on: the kernel's kinds. form: what follows the name, with | where the value goes, '' when it takes nothing. values: fixed words, or where the words come from:
// refusals (the command's codes), parameters (the statement's own), screens (the names @trigger(type=ui) uses) or text.
export const ANNOTATIONS = [
  { namespace: 'front', name: 'message', on: ['command'], form: '(|)', about: 'The words a person sees when the command refuses with this code.', values: 'refusals' },
  { namespace: 'front', name: 'empty', on: ['view'], form: '("|")', about: 'The words a list shows when it has no rows.', values: 'text' },
  { namespace: 'front', name: 'old', on: ['view'], form: '(|)', about: 'The data can be this old, as in 5m, and every screen that shows it says so.', values: ['1m', '5m', '1h'] },
  { namespace: 'front', name: 'cards', on: ['view'], form: '', about: 'The list is drawn as cards and not as a table.', values: [] },
  { namespace: 'front', name: 'aside', on: ['command', 'view'], form: '', about: 'The part goes in a side column on its screens.', values: [] },
  { namespace: 'front', name: 'opens', on: ['view'], form: '("|")', about: 'Each row of the list opens this screen, which links back.', values: 'screens' },
  { namespace: 'front', name: 'session', on: ['command', 'view'], form: '(|)', about: 'These parameters come from the signed-in person, so nobody types them.', values: 'parameters' },
];
