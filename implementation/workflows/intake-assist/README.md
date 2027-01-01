# Intake Assistant

This n8n workflow turns a description into a draft of the Foster Care intake form. It returns the draft to the application and does nothing else. It saves nothing and calls no other workflow. The form works fully without it.

**Status:** built, not released. Its design is in [The Assistant](../../../docs/solution-design/foster-care.md#the-assistant).

| File | Purpose |
| --- | --- |
| [`intake-assistant.json`](intake-assistant.json) | The workflow, ready to import |
| [`test_workflow.cjs`](test_workflow.cjs) | Checks the workflow file. It uses no network, n8n, or model. |

## How It Works

1. The application sends the description and the numbered animals already on the form. Animals that the person removed are included and marked, so they aren't added again.
2. The workflow refuses a request without the secret, and one that is blank, too long, or not valid.
3. The local model drafts the form.
4. The workflow puts the draft into the one structure the application accepts, and returns it.

| Answer | Meaning |
| --- | --- |
| 200 | A draft |
| 400 | The request can't be used |
| 403 | The secret is missing or wrong |
| 502 | There is no draft |

The application checks the draft again, and a person checks it before saving.

## Setting It Up

Each step needs approval, like any release.

1. **Create the credential.** In n8n, add a "Header Auth" credential named `Foster Care intake assistant`. Its header name is `X-Intake-Assistant-Secret`, and its value is a new, long, random secret.
2. **Import the workflow.** Choose that credential in "Intake Description". Choose the existing Ollama credential in "Local Model".
3. **Check the settings.** Saving of successful, failed, and manual executions must be off, and so must saving of progress. Descriptions are then not kept in n8n.
4. **Publish the workflow.** Allow access only from the private network.
5. **Set up the application.** Give it these two values, then restart it:

| Name | Value |
| --- | --- |
| `INTAKE_ASSISTANT_URL` | The workflow's production address on the private network |
| `INTAKE_ASSISTANT_SECRET` | The same secret as in the credential |

To turn the assistant off, remove either value and restart the application. Never add the address or the secret to this repository.

## Checking the File

```text
node test_workflow.cjs
```

This doesn't check how well the model reads a description. Try that in n8n with made-up descriptions before the release.
