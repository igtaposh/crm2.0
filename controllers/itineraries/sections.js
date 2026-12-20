const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export class SectionError extends Error {}

// Missing lists leave an existing selection unchanged. An empty list clears it.
export async function saveDocuments(db, itineraryId, org, branch, body) {
  const policies =
    body.policy_ids ??
    (body.policy === undefined ? undefined : body.policy ? [body.policy] : []);
  const terms =
    body.term_ids ??
    (body.term === undefined ? undefined : body.term ? [body.term] : []);
  for (const ids of [policies, terms]) {
    if (
      ids !== undefined &&
      (!Array.isArray(ids) ||
        !ids.every((id) => typeof id === "string" && uuid.test(id)))
    ) {
      throw new SectionError("Select valid policies and terms.");
    }
  }
  if (policies !== undefined) {
    const valid = await db.query(
      `SELECT id FROM active_policies WHERE organization_id=$1 AND id=ANY($2::uuid[])
       AND status='active' AND ($3::uuid IS NULL OR branch_id IS NULL OR branch_id=$3)`,
      [org, policies, branch],
    );
    if (valid.rowCount !== policies.length)
      throw new SectionError("Choose distinct active policies.");
    await db.query("DELETE FROM itinerary_policies WHERE itinerary_id=$1", [
      itineraryId,
    ]);
    await db.query(
      `INSERT INTO itinerary_policies(itinerary_id,policy_id,position)
       SELECT $1,id,position FROM unnest($2::uuid[]) WITH ORDINALITY AS chosen(id,position)`,
      [itineraryId, policies],
    );
  }
  if (terms !== undefined) {
    const valid = await db.query(
      `SELECT id FROM active_terms WHERE organization_id=$1 AND id=ANY($2::uuid[])
       AND status='active' AND ($3::uuid IS NULL OR branch_id IS NULL OR branch_id=$3)`,
      [org, terms, branch],
    );
    if (valid.rowCount !== terms.length)
      throw new SectionError("Choose distinct active terms.");
    await db.query("DELETE FROM itinerary_terms WHERE itinerary_id=$1", [
      itineraryId,
    ]);
    await db.query(
      `INSERT INTO itinerary_terms(itinerary_id,term_id,position)
       SELECT $1,id,position FROM unnest($2::uuid[]) WITH ORDINALITY AS chosen(id,position)`,
      [itineraryId, terms],
    );
  }
}

function optionalText(value, maxLength) {
  if (value == null) return null;
  if (typeof value !== "string" || value.trim().length > maxLength)
    throw new SectionError("Check the length of the day details.");
  return value.trim() || null;
}

export async function saveDays(db, itineraryId, days, removed = []) {
  if (days === undefined) return;
  if (
    !Array.isArray(days) ||
    !Array.isArray(removed) ||
    !removed.every((id) => typeof id === "string" && uuid.test(id))
  ) {
    throw new SectionError("Invalid day plan.");
  }
  // Only remove days explicitly deleted in the editor.
  if (removed.length)
    await db.query(
      "DELETE FROM itinerary_days WHERE itinerary_id=$1 AND id=ANY($2::uuid[])",
      [itineraryId, removed],
    );
  const existing = await db.query(
    "SELECT id,day_number FROM itinerary_days WHERE itinerary_id=$1 FOR UPDATE",
    [itineraryId],
  );
  const edits = new Set(days.map((day) => day?.id).filter(Boolean));
  const numbers = new Set(
    existing.rows
      .filter((day) => !edits.has(day.id))
      .map((day) => day.day_number),
  );
  const seen = new Set();
  for (const [index, day] of days.entries()) {
    if (!day || typeof day !== "object" || Array.isArray(day))
      throw new SectionError("Invalid day.");
    const number = day.day_number === undefined ? index + 1 : day.day_number;
    if (
      !Number.isInteger(number) ||
      number < 0 ||
      number > 2147483647 ||
      numbers.has(number)
    ) {
      throw new SectionError(
        "Each day needs a unique, non-negative whole number.",
      );
    }
    numbers.add(number);
    const distance = day.distance_km;
    if (
      distance != null &&
      (typeof distance !== "number" ||
        !Number.isFinite(distance) ||
        distance < 0 ||
        distance > 999999.99 ||
        Number(distance.toFixed(2)) !== distance)
    ) {
      throw new SectionError(
        "Enter a distance from 0 to 999999.99 km with up to two decimal places.",
      );
    }
    const values = [
      itineraryId,
      number,
      optionalText(day.title, 200),
      optionalText(day.description, Infinity),
      optionalText(day.starting_point, 150),
      optionalText(day.ending_point, 150),
      distance ?? null,
      optionalText(day.travel_duration, 50),
    ];
    if (day.id) {
      if (
        !edits.has(day.id) ||
        seen.has(day.id) ||
        !existing.rows.some((row) => row.id === day.id)
      )
        throw new SectionError(
          "This day is unavailable. Reopen the itinerary.",
        );
      seen.add(day.id);
      await db.query(
        `UPDATE itinerary_days SET day_number=$2,title=$3,description=$4,starting_point=$5,
         ending_point=$6,distance_km=$7,travel_duration=$8 WHERE itinerary_id=$1 AND id=$9`,
        [...values, day.id],
      );
    } else {
      await db.query(
        `INSERT INTO itinerary_days(itinerary_id,day_number,title,description,starting_point,ending_point,distance_km,travel_duration)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        values,
      );
    }
  }
}
