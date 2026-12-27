import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { capabilities } from 'virtual:local-fixtures';
import { scriptApi } from 'virtual:local-fixtures/script-api';
import type { CapabilitiesDocument, CapabilityParameter } from '@shared/contract';
import { CAPABILITY_COUNTS } from '@shared/contract';
import { visibleCommands, visibleParameters } from '@/ui/Commands';
import { Term, tooltipFields } from '@/ui/Term';

const cap = { ...capabilities, script_api: scriptApi } as unknown as CapabilitiesDocument;
const cli = cap.commands.flatMap(command => command.parameters);
const all: CapabilityParameter[] = [...cli, ...cap.environment, ...cap.model.constants, ...cap.model.required_functions, ...cap.model.optional_functions, ...cap.script_api.functions, ...cap.script_api.options];
describe('sectioned command and tooltip contracts', () => {
  it.each([['fast', 4, 3], ['balanced', 8, 26], ['advanced', 18, 100]] as const)('shows the expected %s command and control counts', (tier, commands, parameters) => {
    expect(visibleCommands(cap.commands, tier)).toHaveLength(commands);
    expect(cap.commands.flatMap(command => visibleParameters(command, tier))).toHaveLength(parameters);
  });
  it(`covers all ${CAPABILITY_COUNTS.parameterLikeObjects} schema parameter tooltips`, () => {
    expect(all).toHaveLength(CAPABILITY_COUNTS.parameterLikeObjects);
    const missing = all.flatMap(parameter => Object.keys(tooltipFields).flatMap(key => {
      const value = parameter.tooltip?.[key as keyof typeof tooltipFields];
      return typeof value === 'string' && value.replace(/\s/g, '').length >= 15 ? [] : [`${parameter.id}: ${key}`];
    }));
    expect(missing).toEqual([]);
  });
  it('renders a description for every CLI tooltip trigger even when closed', () => {
    for (const parameter of cli) {
      const id = `tip-${parameter.id}`;
      const markup = renderToStaticMarkup(createElement(Term, { tipId: id, tip: parameter.tooltip, label: parameter.flag_or_var }));
      expect(markup).toContain(`aria-describedby="${id}"`);
      expect(markup).toContain(`id="${id}" role="tooltip"`);
    }
  });
});
