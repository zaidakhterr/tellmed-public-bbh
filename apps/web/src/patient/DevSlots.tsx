import { useSearchParams } from "react-router";
import { SlotCard } from "./SlotCard.tsx";

/** `/dev/slots?intake=<id>`: the slot card alone, for a signed-in patient. */
export function DevSlots() {
  const [params] = useSearchParams();
  const intakeId = params.get("intake") ?? "";

  return (
    <main className="mx-auto max-w-md px-4 pt-6">
      <SlotCard intakeId={intakeId} onBooked={(booked) => console.info("booked", booked)} />
    </main>
  );
}
