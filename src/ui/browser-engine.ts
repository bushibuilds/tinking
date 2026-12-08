// The site build's engine: the engine inside the page, with the bundled hello Field.
import helloField from "../../site/hello.field.json";
import { createBrowserEngine } from "./browser-engine-core.js";
import { useLocalEngine } from "./transport.js";

useLocalEngine(createBrowserEngine({ hello: JSON.stringify(helloField) }));
