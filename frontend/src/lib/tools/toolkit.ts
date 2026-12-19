import { defineToolkit } from '@assistant-ui/react';
import { ToolCallStatus } from '@/components/ToolCallStatus';
import { TOOL_CATALOG } from '@/lib/settingsStore';
import { executeToolByName } from '@/lib/tools/executors';

const catalogByName = Object.fromEntries(
  TOOL_CATALOG.map((entry) => [entry.name, entry]),
) as Record<(typeof TOOL_CATALOG)[number]['name'], (typeof TOOL_CATALOG)[number]>;

function makeAutoTool(name: keyof typeof catalogByName) {
  const entry = catalogByName[name];
  return {
    description: entry.defaultDescription,
    parameters: entry.parametersSchema,
    execute: async (
      rawArgs: Record<string, unknown>,
      ctx?: { abortSignal?: AbortSignal },
    ) => executeToolByName(name, rawArgs, ctx),
    render: ToolCallStatus,
  };
}

export const toolkit = defineToolkit({
  workspace: makeAutoTool('workspace'),
  calculate: makeAutoTool('calculate'),
  web_lookup: makeAutoTool('web_lookup'),
  search_docs: makeAutoTool('search_docs'),
  run_python: {
    description: 'Run basic Python code and return printed output and the final expression value.',
    parameters: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: 'Python source code to execute',
        },
      },
      required: ['code'],
      additionalProperties: false,
    },
    execute: async (
      rawArgs: Record<string, unknown>,
      ctx?: { abortSignal?: AbortSignal },
    ) => executeToolByName('run_python', rawArgs, ctx),
    render: ToolCallStatus,
  },

  connector: {
    description: catalogByName.connector.defaultDescription,
    parameters: catalogByName.connector.parametersSchema,
    // Read actions auto-execute inside terminusAdapter; mutating/external actions pause for human confirmation.
    render: ToolCallStatus,
  },
});

export const HUMAN_TOOL_NAMES = ['connector'];
