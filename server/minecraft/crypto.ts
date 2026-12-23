import { constants, createCipheriv, createHash, generateKeyPairSync, privateDecrypt } from 'node:crypto';

export const AES_BYTES = 16;
const RSA_BITS = 1024;
const SHA1_BITS = 160;
const SHORTEST_PADDING = 10;

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: RSA_BITS });

export const publicKeyDer = publicKey.export({ type: 'spki', format: 'der' });

export const decryptRsa = (data: Buffer) => {
  const padded = privateDecrypt({ key: privateKey, padding: constants.RSA_NO_PADDING }, data);
  const separator = padded.indexOf(0, 2);
  if (padded[0] !== 0 || padded[1] !== 2 || separator < SHORTEST_PADDING) throw new Error('Invalid RSA padding');
  return padded.subarray(separator + 1);
};

export const encryptCfb8 = (key: Buffer, iv: Buffer, data: Buffer) => {
  const aes = createCipheriv('aes-128-ecb', key, null).setAutoPadding(false);
  const stream = Buffer.concat([iv, Buffer.alloc(data.length)]);
  for (let i = 0; i < data.length; i++) stream[i + AES_BYTES] = data[i]! ^ aes.update(stream.subarray(i, i + AES_BYTES))[0]!;
  return stream.subarray(AES_BYTES);
};

export const sessionHash = (secret: Buffer) => {
  const digest = createHash('sha1').update(secret).update(publicKeyDer).digest('hex');
  return BigInt.asIntN(SHA1_BITS, BigInt(`0x${digest}`)).toString(16);
};
