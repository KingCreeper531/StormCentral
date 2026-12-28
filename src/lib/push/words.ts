import { EVENTS } from "../i18n/es/events";
import { LIB } from "../i18n/es/lib";
import { NOTIFY } from "../i18n/es/notify";
import { PUSH } from "../i18n/es/push";

/** The Spanish that a push message is written with, in the service worker: what it lacks would stand there in English (words.test.ts). */
export const WORDS = { ...LIB, ...EVENTS, ...NOTIFY, ...PUSH };
