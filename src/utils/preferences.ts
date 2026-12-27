import { browserDemoOnly } from './installMode';

// A public demo must not inherit or update installed-app preferences on the same origin.
const temporary = new Map<string, string>();
export const preferences = {
  getItem: (key: string) => browserDemoOnly ? temporary.get(key) ?? null : localStorage.getItem(key),
  setItem: (key: string, value: string) => {
    if (browserDemoOnly) temporary.set(key, value);
    else localStorage.setItem(key, value);
  },
  removeItem: (key: string) => {
    if (browserDemoOnly) temporary.delete(key);
    else localStorage.removeItem(key);
  },
};
