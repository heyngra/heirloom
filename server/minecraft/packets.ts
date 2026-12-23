const BITS = 7;
const VALUE = 0x7f;
const MORE = 0x80;
const VARINT_BYTES = 5;
const FRAME_LENGTH_BYTES = 3;

export const packetReader = (data: Buffer) => {
  let position = 0;

  const bytes = (length: number) => {
    const end = position + length;
    if (length < 0 || end > data.length) throw new RangeError('Packet ended early');
    const taken = data.subarray(position, end);
    position = end;
    return taken;
  };
  const varint = () => {
    let value = 0;
    for (let i = 0; i < VARINT_BYTES; i++) {
      const byte = bytes(1)[0]!;
      value |= (byte & VALUE) << (i * BITS);
      if (byte < MORE) return value;
    }
    throw new RangeError('VarInt is too long');
  };
  const byteArray = () => bytes(varint());

  return { bytes, varint, byteArray, string: () => byteArray().toString('utf8') };
};

export type PacketReader = ReturnType<typeof packetReader>;

export const varint = (value: number) => {
  const bytes: number[] = [];
  let rest = value >>> 0;
  for (; rest >= MORE; rest >>>= BITS) bytes.push((rest & VALUE) | MORE);
  return Buffer.from([...bytes, rest]);
};

export const byteArray = (data: Buffer) => Buffer.concat([varint(data.length), data]);
export const string = (text: string) => byteArray(Buffer.from(text, 'utf8'));
export const packet = (id: number, ...fields: Buffer[]) => byteArray(Buffer.concat([varint(id), ...fields]));

export const takeFrame = (input: Buffer, maxLength: number) => {
  let length = 0;
  for (let i = 0; i < FRAME_LENGTH_BYTES; i++) {
    const byte = input[i];
    if (byte === undefined) return null;
    length |= (byte & VALUE) << (i * BITS);
    if (byte >= MORE) continue;

    if (length > maxLength) throw new RangeError('Frame is too large');
    const start = i + 1;
    const end = start + length;
    return input.length < end ? null : { frame: input.subarray(start, end), rest: input.subarray(end) };
  }
  throw new RangeError('Frame length is too long');
};
