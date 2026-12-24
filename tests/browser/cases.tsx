import { type ComponentType, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button, Form, Input } from "x-govuk-ui";

/*
 * Pages that a test needs and that no example shows. In each, a service does what an example never
 * does, such as a save that fails, a move it refuses or an answer that comes late. A test opens one
 * by its name with the `openCase` fixture. An example is the usage code that services copy, so it
 * is no place for a fault made on purpose.
 */

/** A form whose first send fails before it reaches the service. */
function FormFails() {
  const [sent, setSent] = useState(0);
  return (
    <Form
      onSubmit={async () => {
        await Promise.resolve();
        setSent((count) => count + 1);
        if (sent === 0) {
          throw new Error("The service cannot be reached");
        }
      }}
    >
      <Input name="reference" label="Reference" />
      <Button type="submit">Send</Button>
      <p role="status">Sent {sent} times</p>
    </Form>
  );
}

const cases = {
  "form-fails": FormFails,
} satisfies Record<string, ComponentType>;

export type CaseName = keyof typeof cases;

const Case = cases[location.hash.slice(1) as CaseName];
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Case />
  </StrictMode>,
);
