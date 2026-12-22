import { NotificationStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";

export type LeadNotificationInput = {
  assignmentId: number;
  leadId: number;
  providerId: number;
  providerEmail: string;
  providerName: string;
  customerName: string;
  serviceName: string;
};

export type NotificationResult = {
  assignmentId: number;
  status: NotificationStatus;
  error?: string;
};

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown notification error";
}

export async function sendLeadNotifications(
  assignments: LeadNotificationInput[],
): Promise<NotificationResult[]> {
  let simulateFailure: boolean;

  try {
    const state = await prisma.systemState.findUnique({ where: { id: 1 } });
    if (!state) {
      throw new Error("SystemState id=1 is missing.");
    }
    simulateFailure = state.simulateNotificationFailure;
  } catch (error) {
    const message = getErrorMessage(error);
    console.error("Unable to read notification settings:", error);
    return assignments.map(({ assignmentId }) => ({
      assignmentId,
      status: NotificationStatus.FAILED,
      error: message,
    }));
  }

  return Promise.all(
    assignments.map(async (assignment): Promise<NotificationResult> => {
      const failed = simulateFailure;
      const lastError = failed
        ? "Simulated SMTP delivery timeout (503)"
        : null;
      const sentAt = failed ? null : new Date();

      try {
        await prisma.notificationLog.upsert({
          where: {
            assignmentId_channel: {
              assignmentId: assignment.assignmentId,
              channel: "EMAIL",
            },
          },
          create: {
            leadId: assignment.leadId,
            providerId: assignment.providerId,
            assignmentId: assignment.assignmentId,
            channel: "EMAIL",
            recipient: assignment.providerEmail,
            status: failed ? NotificationStatus.FAILED : NotificationStatus.SENT,
            attempts: 1,
            lastError,
            sentAt,
          },
          update: {
            recipient: assignment.providerEmail,
            status: failed ? NotificationStatus.FAILED : NotificationStatus.SENT,
            attempts: { increment: 1 },
            lastError,
            sentAt,
          },
        });

        return {
          assignmentId: assignment.assignmentId,
          status: failed ? NotificationStatus.FAILED : NotificationStatus.SENT,
          ...(failed
            ? { error: "Simulated SMTP delivery timeout (503)" }
            : {}),
        };
      } catch (error) {
        const message = getErrorMessage(error);
        console.error(
          `Unable to send lead notification for assignment ${assignment.assignmentId}:`,
          error,
        );
        return {
          assignmentId: assignment.assignmentId,
          status: NotificationStatus.FAILED,
          error: message,
        };
      }
    }),
  );
}

export async function retryNotification(
  notificationLogId: number,
  forceSuccess = false,
) {
  const notification = await prisma.notificationLog.findUnique({
    where: { id: notificationLogId },
  });

  if (!notification) {
    throw new Error(`Notification log ${notificationLogId} was not found.`);
  }
  if (notification.channel !== "EMAIL") {
    throw new Error(`Notification log ${notificationLogId} is not an email.`);
  }

  const state = await prisma.systemState.findUnique({ where: { id: 1 } });
  if (!state) {
    throw new Error("SystemState id=1 is missing.");
  }

  const failed = state.simulateNotificationFailure && !forceSuccess;

  return prisma.notificationLog.update({
    where: { id: notificationLogId },
    data: {
      status: failed ? NotificationStatus.FAILED : NotificationStatus.SENT,
      attempts: { increment: 1 },
      lastError: failed ? "Simulated SMTP delivery timeout (503)" : null,
      sentAt: failed ? null : new Date(),
    },
  });
}
