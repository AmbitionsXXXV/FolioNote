import { createAnalyzer } from "@folionote/japanese"
import type { AnalyzedText } from "@folionote/japanese"
import { createKuromojiEngine } from "@folionote/japanese/kuromoji"

export interface AnalyzeRequest {
  id: number
  text: string
}

export interface AnalyzeReply {
  id: number
  analysis: AnalyzedText | null
}

/** The dictionary ships inside the extension, so no text leaves this Mac. */
async function loadDictionaryFile(name: string): Promise<ArrayBuffer> {
  const response = await fetch(new URL(`/dict/${name}`, self.location.origin))
  if (!(response.ok && response.body)) {
    throw new Error(`Dictionary file ${name} is missing`)
  }
  const stream = response.body.pipeThrough(new DecompressionStream("gzip"))
  return new Response(stream).arrayBuffer()
}

const analyzer = createKuromojiEngine({
  loader: { loadArrayBuffer: loadDictionaryFile }
}).then((engine) => createAnalyzer({ engine }))

self.addEventListener(
  "message",
  async (event: MessageEvent<AnalyzeRequest>) => {
    const { id, text } = event.data
    const reply: AnalyzeReply = { id, analysis: null }
    try {
      const { analyze } = await analyzer
      reply.analysis = await analyze(text)
    } catch (error) {
      // The line still shows as plain text; only furigana and lookup are lost.
      console.error("Japanese analysis failed", error)
    }
    // eslint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage takes no targetOrigin
    self.postMessage(reply)
  }
)
