/**
 * Keeps clients built with oRPC v1 working: installed iPhone builds, the
 * loaded browser extension, and web pages opened before a deploy.
 *
 * oRPC v2 changed two things in the JSON it sends, so v1 clients can't read a
 * v2 server's dates or errors, nor the server theirs:
 * - value types are named ("date") instead of numbered (1)
 * - error bodies no longer carry their HTTP status
 *
 * v1 clients call /rpc and v2 clients call /rpc/v2, so this file and the /rpc
 * handler can be deleted once no v1 client is left.
 */
import { RPCSerializer } from "@orpc/server"
import type {
  Context,
  Router,
  RPCJsonSerialization,
  RPCJsonSerializationMeta
} from "@orpc/server"
import { RPCHandler } from "@orpc/server/fetch"
import type { RPCHandlerOptions } from "@orpc/server/fetch"

/** v1's number for each type; it also had 5 (RegExp), which v2 dropped. */
const V1_TYPE_NUMBERS: Record<string, number> = {
  bigint: 0,
  date: 1,
  nan: 2,
  undefined: 3,
  url: 4,
  set: 6,
  map: 7
}

const V2_TYPE_NAMES = new Map(
  Object.entries(V1_TYPE_NUMBERS).map(([name, number]) => [number, name])
)

/** On the wire a v1 type is a number, whatever the v2 types say. */
type WireMeta = [type: unknown, ...path: (string | number)[]]

const mapMetaTypes = (
  serialized: RPCJsonSerialization,
  convert: (type: unknown) => unknown
): RPCJsonSerialization => ({
  ...serialized,
  meta: serialized.meta?.map(([type, ...path]): WireMeta => [
    convert(type),
    ...path
  ]) as RPCJsonSerializationMeta[] | undefined
})

class V1RPCSerializer extends RPCSerializer {
  override serializeJson(data: unknown): RPCJsonSerialization {
    return mapMetaTypes(
      super.serializeJson(data),
      (type) => V1_TYPE_NUMBERS[String(type)]
    )
  }

  override deserializeJson(serialized: RPCJsonSerialization): unknown {
    return super.deserializeJson(
      mapMetaTypes(
        serialized,
        (type) => V2_TYPE_NAMES.get(Number(type)) ?? String(type)
      )
    )
  }
}

const FIRST_ERROR_STATUS = 400

const addErrorStatus = (body: unknown, status: number): unknown => {
  const { json, ...rest } = body as { json: object }
  return { ...rest, json: { ...json, status } }
}

export function createLegacyRpcHandler<T extends Context>(
  router: Router<T>,
  options: RPCHandlerOptions<T> = {}
): RPCHandler<T> {
  return new RPCHandler<T>(router, {
    ...options,
    // v1 has no type for infinity; without one it is sent as null, as v1 did.
    serializer: new V1RPCSerializer({ handlers: { infinity: undefined } }),
    routingInterceptors: [
      ...(options.routingInterceptors ?? []),
      async ({ next }) => {
        const result = await next()
        if (!result.matched || result.response.status < FIRST_ERROR_STATUS) {
          return result
        }
        const { body, status } = result.response
        return {
          ...result,
          response: {
            ...result.response,
            body: addErrorStatus(body, status)
          }
        }
      }
    ]
  })
}
