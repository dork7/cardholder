// Notes are hidden for now: no tab, add action, shortcut or sections. Their data and screens stay.
export const NOTES_ENABLED = false;
// People are hidden for now (owners are tags instead): no People screen, Person field, filter or
// "belongs to" line. Profiles still create and use a Person behind the scenes. Their data stays.
export const PEOPLE_ENABLED = false;

export const DAY_MS = 24 * 60 * 60 * 1000;

export const FREE_CARD_LIMIT = 10;
export const CARD_LIMIT_ENABLED = true;
export const UNLOCK_PRODUCT_ID = 'cardholder.unlimited';

export const NAME_MAX_LENGTH = 60;
export const TAG_MAX_LENGTH = 24;
export const MAX_TAGS = 8;
export const FOLDER_NAME_MAX_LENGTH = 30;
export const PERSON_NAME_MAX_LENGTH = 60;
// Per side; card reading rarely finds a tenth of this, so it only stops a bad backup file from bloating a card.
export const READ_TEXT_MAX_LENGTH = 4000;

export const MIN_PASSPHRASE_LENGTH = 3;
// Drive backup files sit in a cloud account someone else could get into, so they need a passphrase
// that holds up to offline guessing (ADR-0010).
export const MIN_DRIVE_PASSPHRASE_LENGTH = 12;
export const DRIVE_BACKUPS_KEPT = 3;
export const DRIVE_OVERDUE_DAYS = 7;
export const DRIVE_FOLDER_NAME = 'Doc Keeper Backups';
export const PBKDF2_ITERATIONS = 600_000;

// Each card with an expiry date is reminded every day, at REMINDER_HOUR, from this many days before it
// expires until the day it does. The user can change it per card.
export const DEFAULT_REMIND_DAYS = 14;
export const MAX_REMIND_DAYS = 365;
// The reminder choices offered as chips; any other number is typed under Custom.
export const REMIND_DAY_CHOICES = [7, 14, 30] as const;
export const REMINDER_HOUR = 9;
// A card this close to expiry is flagged in the app.
export const EXPIRY_SOON_DAYS = 30;
// A deleted document waits this long in Recently deleted before it is erased.
export const RECENTLY_DELETED_DAYS = 30;
// iOS keeps at most 64 pending local notifications per app.
export const MAX_SCHEDULED_REMINDERS = 60;

// iOS shows four home-screen quick actions; one is Add card.
export const MAX_CARD_SHORTCUTS = 3;
// As many as the home screen widget has rows (modules/home-widget's layout).
export const MAX_WIDGET_CARDS = 9;

// With the app lock on, time in the background after which the app asks to be unlocked again.
export const LOCK_AFTER_BACKGROUND_MS = 30_000;


export const IMAGE_MAX_EDGE = 1600;
export const IMAGE_QUALITY = 0.8;
// Wide enough to stay sharp when a document preview fills a phone screen (about 1200 px on most phones).
export const THUMB_WIDTH = 1000;
export const THUMB_QUALITY = 0.85;
// A PDF card keeps the whole file, inside every backup too.
export const PDF_MAX_BYTES = 10 * 1024 * 1024;
// Page previews in the page picker.
export const PDF_PICKER_EDGE = 320;

// Diagnostics (src/diagnostics/). The log and the last crash stay on the phone until the user sends
// them from Settings → Problems (ADR 0007). The email button needs an address; empty hides it and
// leaves the share sheet, which works anywhere.
export const CRASH_REPORT_EMAIL = '';
export const LOG_KEEP_LINES = 300;
export const LOG_FILE_MAX_BYTES = 128 * 1024;
// What a mailto: link can carry safely; the share sheet sends the whole report.
export const REPORT_EMAIL_MAX_CHARS = 8000;
