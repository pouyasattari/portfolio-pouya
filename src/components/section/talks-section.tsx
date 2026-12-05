import { DATA } from "@/data/resume";
import { EventsSection, type EventItem } from "@/components/section/workshops-section";

export default function TalksSection() {
  return (
    <EventsSection
      id="talks"
      label="Talks"
      items={DATA.talks as unknown as ReadonlyArray<EventItem>}
    />
  );
}
