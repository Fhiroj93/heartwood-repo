"use client";

import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useDeferredValue, useEffect } from "react";
import { Slab } from "@/components/slice/slab";
import { addressFromPath, type Address } from "@/lib/github/address";
import { open, openStart, sameAddress, stopReading, useReading } from "@/lib/reader/store";
import { Failure } from "./failure";
import { Progress } from "./progress";
import { Summary } from "./summary";
import { Welcome } from "./welcome";

const ReportView = dynamic(() => import("@/components/report/report-view").then((module) => module.ReportView));

/** The first screen of the start page and of every report. It stays when the address changes, so one tree can turn into the next. */
export function Reader() {
  const router = useRouter();
  const result = addressFromPath(usePathname());
  const wanted: Address | null = result?.ok ? result.address : null;
  const [owner, name] = [wanted?.owner, wanted?.name];
  const reading = useReading();

  useEffect(() => {
    if (owner && name) void open({ owner, name });
    else void openStart();
  }, [owner, name]);

  // For one moment after a click the address is new and the store still holds the old report.
  const isCurrent = sameAddress(reading.address, wanted);
  const { steps, growth, report, problem, isSaved } = reading;
  const phase = !wanted ? "start" : isCurrent ? reading.phase : "reading";
  const stepsDone = isCurrent ? Object.values(steps).filter((step) => step && step.state !== "working").length : 0;
  // The report is long. React builds it in small pieces, so the tree keeps growing smoothly beside it.
  const built = useDeferredValue(report);
  const again = () => void (wanted && open(wanted, { isLive: true }));

  return (
    <>
      <section className="hero on-a" data-phase={phase} aria-labelledby="top-title">
        <Slab growth={isCurrent ? growth : null} isReading={phase === "reading"} stepsDone={stepsDone} />
        <div className="hero-text">
          {phase === "start" && <Welcome />}
          {phase === "reading" && wanted && (
            <Progress
              address={wanted}
              steps={isCurrent ? steps : {}}
              onStop={() => {
                stopReading();
                router.push("/");
              }}
            />
          )}
          {phase === "ready" && report && wanted && <Summary report={report} asked={wanted} isSaved={isSaved} onLive={again} />}
          {phase === "failed" && wanted && problem && <Failure address={wanted} problem={problem} onRetry={again} />}
        </div>
      </section>
      {phase === "ready" && report && built === report && <ReportView key={report.facts.takenAt} report={report} />}
    </>
  );
}
