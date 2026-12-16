const COLOR_LITERAL_PATTERN =
  /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b|\b(?:rgba?|hsla?)\s*\(/;

const THEME_INTERNAL_NAMES = new Set(['Seed', 'SeedRole', 'THEME_CONFIG']);

function isThemeFile(filename) {
  const normalized = filename.replace(/\\/g, '/');
  return (
    normalized.includes('/src/theme/') ||
    normalized.includes('/eslint-rules/') ||
    normalized.includes('.test.') ||
    normalized.includes('/tests/')
  );
}

function isThemeModuleSource(source) {
  return (
    source === '@/theme/config' ||
    source.startsWith('@/theme/config') ||
    source.endsWith('/theme/config') ||
    source.endsWith('/theme/palettes/builtins')
  );
}

export const billoRulesPlugin = {
  rules: {
    'no-color-literals': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Disallow hex, rgb(), and hsl() color literals outside src/theme/',
        },
        schema: [],
        messages: {
          noColorLiteral:
            'Color literal "{{value}}" is forbidden outside src/theme/. Use semantic theme tokens (theme.vars.billo.* or MUI palette slots).',
        },
      },
      create(context) {
        if (isThemeFile(context.filename)) {
          return {};
        }
        return {
          Literal(node) {
            if (typeof node.value === 'string' && COLOR_LITERAL_PATTERN.test(node.value)) {
              context.report({
                node,
                messageId: 'noColorLiteral',
                data: { value: node.value },
              });
            }
          },
          TemplateElement(node) {
            const raw = node.value?.raw ?? '';
            if (COLOR_LITERAL_PATTERN.test(raw)) {
              context.report({
                node,
                messageId: 'noColorLiteral',
                data: { value: raw.trim() },
              });
            }
          },
        };
      },
    },
    'no-theme-internals': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Disallow importing Seed, SeedRole, or THEME_CONFIG outside src/theme/',
        },
        schema: [],
        messages: {
          noThemeInternal:
            'Importing "{{name}}" outside src/theme/ violates the theme token boundary (§10.8).',
        },
      },
      create(context) {
        if (isThemeFile(context.filename)) {
          return {};
        }
        return {
          ImportDeclaration(node) {
            const source = node.source?.value ?? '';
            if (!isThemeModuleSource(source)) {
              return;
            }
            for (const specifier of node.specifiers) {
              if (
                specifier.type === 'ImportSpecifier' &&
                THEME_INTERNAL_NAMES.has(specifier.imported.name)
              ) {
                context.report({
                  node: specifier,
                  messageId: 'noThemeInternal',
                  data: { name: specifier.imported.name },
                });
              }
            }
          },
        };
      },
    },
  },
};
