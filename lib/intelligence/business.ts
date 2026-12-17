import type { Prisma } from "@prisma/client";
import type { Profile } from "./profile";
type Tx = Prisma.TransactionClient;
export async function businessFor(
  tx: Tx,
  owner: string,
  name: string,
  p: Profile,
) {
  if (p.businessId) {
    const [row] = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM intelligence.business WHERE owner=${owner} AND id=${p.businessId} AND name=${name} AND industry=${p.industry} AND country=${p.country} AND city=${p.city} FOR SHARE`;
    return row?.id;
  }
  const [row] = await tx.$queryRaw<
    { id: string }[]
  >`INSERT INTO intelligence.business(owner,name,industry,country,city) VALUES(${owner},${name},${p.industry},${p.country},${p.city}) RETURNING id`;
  return row.id;
}
export async function bind(tx: Tx, calendar: string, id: string) {
  await tx.$executeRaw`INSERT INTO intelligence.binding(calendar,business) VALUES(${calendar},${id})`;
}
