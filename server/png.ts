import { ICON_SIZE } from './story.ts';

const URL_START = 'data:image/png;base64,';

const SIZE_HEX = ICON_SIZE.toString(16).padStart(8, '0');
const ICON_START = Buffer.from(`89504e470d0a1a0a0000000d${Buffer.from('IHDR').toString('hex')}${SIZE_HEX}${SIZE_HEX}`, 'hex');

const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

const base64Of = (url: string) => url.slice(URL_START.length);

export const toDataUrl = (png: Uint8Array) => URL_START + png.toBase64();
export const fromDataUrl = (url: string) => Uint8Array.fromBase64(base64Of(url));

export const isIcon = (url: string) =>
  url.startsWith(URL_START) &&
  BASE64.test(base64Of(url)) &&
  Buffer.from(base64Of(url), 'base64').subarray(0, ICON_START.length).equals(ICON_START);
