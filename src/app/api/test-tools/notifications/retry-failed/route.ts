import { NotificationStatus } from "@/generated/prisma/enums";
import { retryNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { requireAdmin, unauthorizedResponse } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (!(await requireAdmin(request))) {
    return unauthorizedResponse();
  }

  try {
    const failedNotifications = await prisma.notificationLog.findMany({
      where: {
        status: NotificationStatus.FAILED,
        channel: "EMAIL",
      },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });

    const results = await Promise.all(
      failedNotifications.map(async ({ id }) => {
        try {
          const notification = await retryNotification(id);
          return { id, status: notification.status };
        } catch (error) {
          console.error(`Unable to retry notification ${id}:`, error);
          return {
            id,
            status: NotificationStatus.FAILED,
            error:
              error instanceof Error ? error.message : "Unknown retry error",
          };
        }
      }),
    );

    return Response.json({
      attempted: results.length,
      succeeded: results.filter(
        ({ status }) => status === NotificationStatus.SENT,
      ).length,
      failed: results.filter(
        ({ status }) => status === NotificationStatus.FAILED,
      ).length,
      results,
    });
  } catch (error) {
    console.error("Unable to load failed notifications:", error);
    return Response.json(
      { error: "Unable to retry failed notifications." },
      { status: 500 },
    );
  }
}
