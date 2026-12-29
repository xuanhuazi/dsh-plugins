export function createMemoryTools(service) {
  const json = (value) => JSON.stringify(value, null, 2);
  const sessionOf = (exec) => exec && exec.agent ? exec.agent.id : undefined;
  return [
    {
      name: 'memory_search',
      description: 'Search persistent memory topics by keywords across user/project/local scopes. Use before saving to avoid duplicates. Returns matching topics with scope, name, description, path, snippet, modified time and score.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Keywords or phrase to search for.' },
          scope: { type: 'string', enum: ['user', 'project', 'local', 'all'], description: 'Scope filter; defaults to all.' },
          type: { type: 'string', enum: ['user', 'feedback', 'project', 'reference'], description: 'Optional memory type filter.' },
          limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Maximum number of results.' },
        },
        required: ['query'],
        additionalProperties: false,
      },
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : json(value) }] },
      async execute(args, exec) {
        const query = String(args && args.query || '').trim();
        if (!query) throw new Error('memory_search 需要非空 query。');
        const result = await service.search(query, { scope: args.scope, type: args.type, limit: args.limit }, sessionOf(exec));
        return json(result);
      },
    },
    {
      name: 'memory_read',
      description: 'Read the full Markdown file of a memory topic (including frontmatter). Returns a clear error when the topic or scope does not exist or is unavailable.',
      parameters: {
        type: 'object',
        properties: {
          scope: { type: 'string', enum: ['user', 'project', 'local'], description: 'Memory scope.' },
          name: { type: 'string', description: 'Topic stable name.' },
        },
        required: ['scope', 'name'],
        additionalProperties: false,
      },
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : json(value) }] },
      async execute(args, exec) {
        const result = await service.read(args.scope, args.name, sessionOf(exec));
        return result.raw;
      },
    },
    {
      name: 'memory_save',
      description: 'Create or update one persistent memory topic in Markdown. Normalizes name/type, rejects credentials and oversized topics, writes atomically and rebuilds MEMORY.md. Search first; update an existing topic with the same name instead of duplicating. Four types: user (role/long-lived preferences), feedback (corrections/confirmed practices), project (conventions/decisions/project state), reference (external docs/endpoints). Never save secrets, code-derivable facts, transient progress, or content already in AGENTS.md/CLAUDE.md.',
      parameters: {
        type: 'object',
        properties: {
          scope: { type: 'string', enum: ['user', 'project', 'local'] },
          type: { type: 'string', enum: ['user', 'feedback', 'project', 'reference'] },
          name: { type: 'string', description: 'Stable topic name; lowercase letters, digits, underscores or hyphens.' },
          description: { type: 'string', description: 'One-line summary used in the memory index.' },
          content: { type: 'string', description: 'Markdown body; concise, single-topic.' },
        },
        required: ['scope', 'type', 'name', 'description', 'content'],
        additionalProperties: false,
      },
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : json(value) }] },
      async execute(args, exec) {
        const result = await service.save(args.scope, { type: args.type, name: args.name, description: args.description, content: args.content }, sessionOf(exec));
        return json(result);
      },
    },
    {
      name: 'memory_delete',
      description: 'Archive (move to .trash) a persistent memory topic and rebuild MEMORY.md. Only use when a memory is confirmed stale or wrong; prefer memory_save to update it.',
      parameters: {
        type: 'object',
        properties: {
          scope: { type: 'string', enum: ['user', 'project', 'local'] },
          name: { type: 'string', description: 'Topic name to delete.' },
        },
        required: ['scope', 'name'],
        additionalProperties: false,
      },
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : json(value) }] },
      async execute(args, exec) {
        return json(await service.delete(args.scope, args.name, sessionOf(exec)));
      },
    },
  ];
}
