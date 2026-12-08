import { describe, expect, it } from 'vitest';

import { fmtPlural } from '../src/generated/copy';
import { chatText } from '../src/live/chatCopy';
import { liveText } from '../src/live/liveCopy';
import { safetyText } from '../src/live/safetyCopy';
import { setLocale } from '../src/i18n/locale';

/**
 * Plurales EN de las superficies reales (R-5). El ES no define `.one/.other`:
 * cae al texto base como antes, y esos asserts quedan en los tests de copy.
 */
describe('plurales EN (R-5)', () => {
  it('con en usa .one para 1 y .other para el resto', () => {
    setLocale('en');
    expect(liveText.plural('profiles', 1)).toBe('1 person');
    expect(liveText.plural('profiles', 6)).toBe('6 people');
    expect(fmtPlural('a11y.notificationsBadge', 1)).toBe('1 unread notification');
    expect(fmtPlural('a11y.notificationsBadge', 6)).toBe('6 unread notifications');
    expect(fmtPlural('notif.unread', 1)).toBe('1 unread');
    expect(chatText.plural('unreadA11y', 1)).toBe('1 unread message');
    expect(chatText.plural('unreadA11y', 6)).toBe('6 unread messages');
    expect(safetyText.plural('notifUnread', 1)).toBe('1 unread');
  });

  it('con es no hay variantes: el plural base no cambia', () => {
    setLocale('es');
    expect(liveText.plural('profiles', 1)).toBe('1 perfiles');
    expect(liveText.plural('profiles', 6)).toBe('6 perfiles');
  });
});
