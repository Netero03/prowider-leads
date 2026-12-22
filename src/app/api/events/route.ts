import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const POLL_INTERVAL_MS = 1_500;
const HEARTBEAT_INTERVAL_MS = 15_000;
const STREAM_DURATION_MS = 50_000;

export async function GET(request: Request): Promise<Response> {
  let stopPolling = () => {};
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let open = true;
      const closeOnAbort = () => {
        if (open) {
          open = false;
          controller.close();
        }
        request.signal.removeEventListener("abort", closeOnAbort);
      };
      stopPolling = () => {
        open = false;
      };

      request.signal.addEventListener("abort", closeOnAbort, { once: true });

      const poll = async () => {
        const startedAt = Date.now();
        let lastVersion: number | undefined;
        let lastHeartbeat = startedAt;

        try {
          while (open && Date.now() - startedAt < STREAM_DURATION_MS) {
            await new Promise<void>((resolve) =>
              setTimeout(resolve, POLL_INTERVAL_MS),
            );
            if (!open || Date.now() - startedAt >= STREAM_DURATION_MS) {
              break;
            }

            const state = await prisma.systemState.findUnique({
              where: { id: 1 },
              select: { dashboardVersion: true, updatedAt: true },
            });
            if (!open) {
              break;
            }
            if (!state) {
              throw new Error("SystemState id=1 is missing.");
            }

            if (state.dashboardVersion !== lastVersion) {
              controller.enqueue(
                encoder.encode(
                  `event: update\ndata: ${JSON.stringify({
                    version: state.dashboardVersion,
                    updatedAt: state.updatedAt,
                  })}\n\n`,
                ),
              );
              lastVersion = state.dashboardVersion;
            }

            if (Date.now() - lastHeartbeat >= HEARTBEAT_INTERVAL_MS) {
              controller.enqueue(encoder.encode(": heartbeat\n\n"));
              lastHeartbeat = Date.now();
            }
          }

          if (open) {
            open = false;
            controller.close();
          }
        } catch (error) {
          console.error("Dashboard event stream failed:", error);
          if (open) {
            open = false;
            controller.error(error);
          }
        } finally {
          request.signal.removeEventListener("abort", closeOnAbort);
        }
      };

      if (request.signal.aborted) {
        closeOnAbort();
      } else {
        void poll();
      }
    },
    cancel() {
      stopPolling();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
