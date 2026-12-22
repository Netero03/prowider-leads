import { config } from "dotenv";

const services = [
  {
    id: 1,
    code: "SERVICE_1",
    name: "Service 1",
    description: "Service 1",
    requiredMandatoryCount: 1,
    requiredRotatingCount: 2,
  },
  {
    id: 2,
    code: "SERVICE_2",
    name: "Service 2",
    description: "Service 2",
    requiredMandatoryCount: 1,
    requiredRotatingCount: 2,
  },
  {
    id: 3,
    code: "SERVICE_3",
    name: "Service 3",
    description: "Service 3",
    requiredMandatoryCount: 2,
    requiredRotatingCount: 1,
  },
];

const providers = Array.from({ length: 8 }, (_, index) => {
  const id = index + 1;

  return {
    id,
    name: `Provider ${id}`,
    email: `provider${id}@prowider.dev`,
  };
});

const providerServices = [
  { serviceId: 1, providerId: 1, isMandatory: true, rotationOrder: 0 },
  { serviceId: 1, providerId: 2, isMandatory: false, rotationOrder: 1 },
  { serviceId: 1, providerId: 3, isMandatory: false, rotationOrder: 2 },
  { serviceId: 1, providerId: 4, isMandatory: false, rotationOrder: 3 },
  { serviceId: 2, providerId: 5, isMandatory: true, rotationOrder: 0 },
  { serviceId: 2, providerId: 6, isMandatory: false, rotationOrder: 1 },
  { serviceId: 2, providerId: 7, isMandatory: false, rotationOrder: 2 },
  { serviceId: 2, providerId: 8, isMandatory: false, rotationOrder: 3 },
  { serviceId: 3, providerId: 1, isMandatory: true, rotationOrder: 0 },
  { serviceId: 3, providerId: 4, isMandatory: true, rotationOrder: 0 },
  { serviceId: 3, providerId: 2, isMandatory: false, rotationOrder: 1 },
  { serviceId: 3, providerId: 3, isMandatory: false, rotationOrder: 2 },
  { serviceId: 3, providerId: 5, isMandatory: false, rotationOrder: 3 },
  { serviceId: 3, providerId: 6, isMandatory: false, rotationOrder: 4 },
  { serviceId: 3, providerId: 7, isMandatory: false, rotationOrder: 5 },
  { serviceId: 3, providerId: 8, isMandatory: false, rotationOrder: 6 },
];

async function main() {
  config({ path: [".env.local", ".env"] });
  const { prisma } = await import("../src/lib/prisma");

  try {
    await prisma.systemState.upsert({
      where: { id: 1 },
      create: { id: 1 },
      update: {},
    });

    for (const service of services) {
      const { id, ...data } = service;
      await prisma.service.upsert({
        where: { id },
        create: service,
        update: data,
      });
    }

    for (const provider of providers) {
      await prisma.provider.upsert({
        where: { id: provider.id },
        create: {
          ...provider,
          monthlyQuota: 10,
          isActive: true,
        },
        update: {
          name: provider.name,
          email: provider.email,
          monthlyQuota: 10,
        },
      });
    }

    for (const providerService of providerServices) {
      const { serviceId, providerId, ...data } = providerService;
      await prisma.providerService.upsert({
        where: { serviceId_providerId: { serviceId, providerId } },
        create: providerService,
        update: data,
      });
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("Failed to seed the database:", error);
  process.exitCode = 1;
});
