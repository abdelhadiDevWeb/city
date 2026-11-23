// One-off migration for the November 2026 security & billing update.
//
//   bun scripts/migrate-2026-11.ts            -> dry run: reports what would change
//   bun scripts/migrate-2026-11.ts --apply    -> applies the changes
//
// 1. Residents still using the old shared default password ("City@2026") must choose their
//    own at next login: sets `mustChangePassword` on them.
// 2. Old charges get `idUser` (the flat's current owner) so they show in the resident's app
//    and are no longer matched by name.
//
// Safe to run more than once. Back up the database before using --apply.
import { trustedFilter } from "../utils/mongo";
import { connectMongo, disconnectMongo } from "../db/mongoose";
import { Appartement } from "../models/Appartement";
import { Charge } from "../models/Charge";
import { User } from "../models/User";

const APPLY = process.argv.includes("--apply");
const OLD_DEFAULT_PASSWORDS = ["City@2026", "City@2026!", "City@2026!Sec"];

async function flagDefaultPasswords() {
  const users = await User.find(trustedFilter({ mustChangePassword: { $ne: true } })).select("+motDePasseHash");
  let flagged = 0;
  for (const u of users) {
    if (!u.motDePasseHash) continue;
    for (const pwd of OLD_DEFAULT_PASSWORDS) {
      if (await Bun.password.verify(pwd, u.motDePasseHash)) {
        flagged++;
        if (APPLY) await User.updateOne({ _id: u._id }, { $set: { mustChangePassword: true } });
        break;
      }
    }
  }
  console.log(`Residents on a shared default password: ${flagged} of ${users.length}${APPLY ? " (flagged)" : ""}`);
}

async function backfillChargeOwners() {
  const charges = await Charge.find(trustedFilter({ idUser: { $in: [null] }, idAppartement: { $type: "objectId" as const } }));
  const flats = await Appartement.find({ _id: trustedFilter({ $in: charges.flatMap((c) => (c.idAppartement ? [c.idAppartement] : [])) }) });
  const ownerByFlat = new Map(flats.map((f) => [String(f._id), f.idProprietaire]));
  let linked = 0;
  for (const c of charges) {
    const owner = ownerByFlat.get(String(c.idAppartement));
    if (!owner) continue;
    linked++;
    if (APPLY) await Charge.updateOne({ _id: c._id }, { $set: { idUser: owner } });
  }
  console.log(`Charges linked to their flat's owner: ${linked} of ${charges.length}${APPLY ? " (updated)" : ""}`);
}

await connectMongo();
try {
  console.log(APPLY ? "Applying migration..." : "Dry run (add --apply to change data)...");
  await flagDefaultPasswords();
  await backfillChargeOwners();
} finally {
  await disconnectMongo();
}
