/** Archive volumes from before about 2016 are gzipped (`.gz`); everything else comes as it is. `most`: give up past this many bytes. */
export async function gunzipIfNeeded(bytes: Uint8Array, most = Infinity): Promise<Uint8Array> {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  let stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
  if (most < Infinity) {
    let n = 0;
    const count = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      transform(part, to) {
        n += part.length;
        if (n > most) to.error(new Error("The file is too big"));
        else to.enqueue(part);
      },
    });
    stream = stream.pipeThrough(count);
  }
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
