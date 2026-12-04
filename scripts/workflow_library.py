"""Build the career workflow library and its progressively enhanced live viewer."""
from collections import defaultdict
from html import escape
import json
from pathlib import Path
import re


def workflow_library(root: Path) -> str:
    items = json.loads((root / 'content/workflows.json').read_text())
    groups = defaultdict(list)
    panels = []
    slugs = set()
    for item in items:
        slug = item['slug']
        if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', slug) or slug in slugs:
            raise ValueError(f'Invalid workflow slug: {slug}')
        if not (root / 'workflows/files' / f'{slug}.json').is_file():
            raise FileNotFoundError(f'Missing workflow export for {slug}')
        slugs.add(slug)
        groups[item['stage']].append(item)
        title = escape(item['title'])
        steps = ''.join(f'<li>{escape(step)}</li>' for step in item['steps'])
        panels.append(f'''
<article class="wf-panel" id="{slug}" data-legacy-id="{int(item['id'])}" data-topic="{escape(item['stage'])}" aria-labelledby="title-{slug}">
  <h2 id="title-{slug}">{title}</h2>
  <p class="wf-summary">{escape(item['summary'])}</p>
  <div class="wf-actions">
    <ol class="wf-steps" aria-label="Workflow operations">{steps}</ol>
    <a class="wf-download" href="files/{slug}.json" download="{title}.json">Download JSON <span aria-hidden="true">↓</span></a>
  </div>
</article>''')

    links, choices, topics = [], [], []
    for stage, members in groups.items():
        label = escape(stage)
        rows = ''.join(f'<li><a href="#{i["slug"]}">{escape(i["title"])}</a></li>' for i in members)
        links.append(f'<section data-topic="{label}"><h2>{label}</h2><ul>{rows}</ul></section>')
        options = ''.join(f'<option value="{i["slug"]}">{escape(i["title"])}</option>' for i in members)
        choices.append(f'<optgroup label="{label}">{options}</optgroup>')
        topics.append(f'<option>{label}</option>')

    return f'''<section class="wrap wf-hero">
  <h1>Career workflows<span class="accent">.</span></h1>
  <p>Find a role, tailor an application or prepare for an interview.</p>
</section>
<div class="wrap wf-layout">
  <nav class="wf-library" aria-label="Workflow collection">
    <label class="wf-filter" hidden>Topic<select><option value="">All topics</option>{''.join(topics)}</select></label>
    <label class="wf-picker" hidden>Workflow<select>{''.join(choices)}</select></label>
    <div class="wf-list">{''.join(links)}</div>
  </nav>
  <div class="wf-panels">{''.join(panels)}
    <div class="wf-stage" hidden aria-label="Interactive workflow preview">
      <div class="wf-stage-message" role="status"><span>Loading live canvas…</span><button type="button" hidden>Retry preview</button></div>
    </div>
  </div>
</div>'''
