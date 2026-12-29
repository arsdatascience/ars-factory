export const GIT_TEAM_CLIENT_SCRIPT = `
    function renderGitTeamView(gitData) {
      const host = byId('tops-view-git');
      if (!host) return;
      if (!gitData || !gitData.available) {
        host.replaceChildren(el('p', 'text-xs text-muted-foreground', t('Sincronização Git indisponível.', 'Git sync unavailable.')));
        return;
      }

      const repos = gitData.repositories || [];
      const collabs = gitData.collaborators || [];
      const overlaps = gitData.overlaps || [];

      const topBar = el('div', 'flex flex-wrap items-center justify-between gap-2');
      topBar.append(
        el('p', 'text-xs text-muted-foreground', repos.length + ' repositórios monitorados · ' + collabs.length + ' sessões/branches de colaboradores · ' + overlaps.length + ' conflito(s) de arquivo detectado(s)'),
        actionButton('Sincronizar GitHub & Produção', 'px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-bold', async () => {
          const res = await postJson('/api/v1/ops/git-team/sync', {});
          if (res?.overview) renderGitTeamView(res.overview);
        })
      );

      const repoGrid = el('div', 'grid grid-cols-1 md:grid-cols-3 gap-2.5');
      for (const r of repos) {
        const box = el('div', 'p-2.5 rounded-xl bg-muted/35 border border-border/80 text-xs space-y-1');
        box.append(
          el('p', 'font-mono font-bold text-foreground truncate', r.repoFullName),
          el('p', 'text-[10px] font-mono text-muted-foreground', 'Sistema: ' + r.systemSlug + ' · Base: ' + r.defaultBranch + (r.deployBranch && r.deployBranch !== r.defaultBranch ? ' · Deploy: ' + r.deployBranch : '')),
          el('p', 'text-[10px] font-mono text-clinical-500', 'Prod SHA: ' + (r.prodCommitSha ? r.prodCommitSha.slice(0, 10) : '—') + ' | Head: ' + (r.headCommitSha ? r.headCommitSha.slice(0, 10) : '—'))
        );
        repoGrid.append(box);
      }

      const overlapNodes = overlaps.length
        ? overlaps.map((o) => el('div', 'px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs font-mono text-rose-400', '[CONFLITO IMINENTE] ' + o.repoFullName + ' → ' + o.file + ' (editado por: ' + o.actors.join(', ') + ')'))
        : [el('p', 'text-xs text-status-success', t('Nenhuma sobreposição de arquivos entre colaboradores.', 'No overlapping files across collaborators.'))];

      const colTable = collabs.length
        ? simpleTable(
            [t('Colaborador', 'Collaborator'), t('Repositório', 'Repository'), 'Branch / Commit', t('Delta vs Main', 'Delta vs Main'), 'Dirty Files', 'Status', t('Visto em', 'Last Seen')],
            collabs.map((c) => {
              const stCls = c.syncStatus === 'conflict_risk' ? 'text-rose-400' : c.syncStatus === 'behind' || c.syncStatus === 'diverged' ? 'text-amber-400' : 'text-status-success';
              return [
                el('span', 'font-semibold text-foreground', c.userName || c.actorHandle),
                el('span', 'font-mono text-xs', c.repoFullName),
                el('span', 'font-mono text-xs', c.branchName + ' @ ' + (c.commitSha ? c.commitSha.slice(0, 8) : '—')),
                el('span', 'font-mono text-xs', '+' + c.aheadBy + ' / -' + c.behindBy),
                el('span', 'font-mono text-xs', String(c.dirtyFiles)),
                el('span', 'font-mono text-xs font-bold uppercase ' + stCls, c.syncStatus),
                el('span', 'font-mono text-[10px] text-muted-foreground', new Date(c.lastSeenAt).toLocaleString(localeCode()))
              ];
            })
          )
        : el('p', 'text-xs text-muted-foreground', t('Nenhum heartbeat IDE/GitHub registrado ainda. Use POST /api/v1/ops/git-heartbeat ou configure o Webhook do GitHub.', 'No IDE/GitHub heartbeat recorded yet.'));

      host.replaceChildren(topBar, repoGrid, ...overlapNodes, colTable);
    }
`;
