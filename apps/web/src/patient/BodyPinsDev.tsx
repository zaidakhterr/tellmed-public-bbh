import { useSearchParams } from "react-router";
import { BodyPins } from "./BodyPins.tsx";

/** /dev/pins?intake=<id> (add &readOnly=1 for the clinic's view): the body pins alone. */
export function BodyPinsDev() {
  const [params] = useSearchParams();
  const intakeId = params.get("intake") ?? "";
  const readOnly = params.get("readOnly") === "1";

  return (
    <div className="mx-auto max-w-md px-4 pt-4 pb-10">
      <h1 className="mb-3 text-lg font-semibold">Body pins</h1>
      {intakeId ? (
        <BodyPins key={`${intakeId}-${readOnly}`} intakeId={intakeId} readOnly={readOnly} />
      ) : (
        <p className="text-sm text-muted-foreground">Add ?intake=&lt;id&gt; to the address.</p>
      )}
    </div>
  );
}
