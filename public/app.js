const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const titles = {
  channel: ['YouTube Channel Analyzer Tool', 'Subscribers, views, upload consistency, SEO, engagement aur growth score analyze kare.'],
  video: ['YouTube Video Analyzer Tool', 'Video SEO, keyword density, velocity, tags aur channel benchmark analyze kare.'],
  viral: ['YouTube Viral Topic Finder', 'Niche ke hisaab se viral topics, hooks aur keywords suggest kare.'],
  trending: ['YouTube Trending Video Finder', 'Country aur live YouTube category ke according trending videos dikhaye.'],
  competitor: ['YouTube Competitor Analyzer', 'Competitor channel ke best videos, upload timing, views aur keywords analyze kare.'],
  niche: ['YouTube Niche Finder Tool', 'Demand, competition, freshness, content gap aur monetization angle suggest kare.'],
  score: ['YouTube Growth Score Checker', 'Channel ko 100 me score de: SEO, consistency, engagement aur performance.']
};

let reportCount = Number(localStorage.getItem('yt_reports') || 0);
$('#statTools').textContent = reportCount;

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2200);
}

function n(num) {
  return Number(num || 0).toLocaleString('en-IN');
}

function dateShort(value) {
  if (!value) return 'N/A';
  return new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function scoreClass(score) {
  if (score >= 75) return 'good';
  if (score >= 50) return 'warn';
  return 'bad';
}

function setLoading(label = 'Analyzing live YouTube data...') {
  $('#results').innerHTML = `<div class="loading"><div class="spinner"></div><div><strong>${label}</strong><p style="margin:4px 0 0;color:var(--muted)">Please wait, report generate ho raha hai.</p></div></div>`;
}

function showError(error) {
  $('#results').innerHTML = `<div class="error"><strong>Problem:</strong> ${escapeHtml(error?.message || error || 'Something went wrong')}<br><small>API key, input URL/ID, ya quota check kare.</small></div>`;
}

function escapeHtml(str = '') {
  return String(str).replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
}

function escapeAttr(str = '') {
  return escapeHtml(str).replace(/`/g, '&#96;');
}

function scoreRing(score) {
  const val = Math.round(score || 0);
  return `<div class="score-ring" style="--score:${val}"><strong>${val}</strong></div>`;
}

function metric(label, value, sub = '') {
  return `<div class="metric"><small>${label}</small><strong>${value}</strong>${sub ? `<p style="margin:6px 0 0;color:var(--muted);font-size:12px">${sub}</p>` : ''}</div>`;
}

function chips(items = []) {
  if (!items.length) return '<p style="color:var(--muted)">No keywords found.</p>';
  return `<div class="keyword-cloud">${items.map(item => `<span>${escapeHtml(item.keyword || item)}</span>`).join('')}</div>`;
}

function copyBox(title, text) {
  return `<div class="copy-box"><div><strong>${escapeHtml(title)}</strong><button class="copy-btn" data-copy="${escapeAttr(text)}">Copy</button></div><pre>${escapeHtml(text)}</pre></div>`;
}

function videoCards(videos = []) {
  if (!videos.length) return '<p style="color:var(--muted)">No videos found.</p>';
  return `<div class="video-grid">${videos.map(v => `
    <article class="video-card">
      ${v.thumbnail ? `<img src="${v.thumbnail}" alt="${escapeHtml(v.title)}">` : ''}
      <div class="video-body">
        <h4><a href="${v.url}" target="_blank">${escapeHtml(v.title)}</a></h4>
        <p>${escapeHtml(v.channelTitle || '')} • ${dateShort(v.publishedAt)} • ${escapeHtml(v.duration?.label || '')}</p>
        <div class="video-meta">
          <span class="chip">👁 ${n(v.views)}</span>
          <span class="chip">👍 ${n(v.likes)}</span>
          <span class="chip">💬 ${n(v.comments)}</span>
          <span class="chip">⚡ ${n(v.viewsPerDay || 0)}/day</span>
          <span class="chip ${scoreClass(v.seo?.score || 0)}">SEO ${v.seo?.score || 0}</span>
        </div>
      </div>
    </article>`).join('')}</div>`;
}

function recommendations(items = []) {
  if (!items.length) return '<p style="color:var(--muted)">No recommendations.</p>';
  return `<div class="list">${items.map((item, index) => `<div class="list-item"><strong>${index + 1}. Recommendation</strong><span>${escapeHtml(item)}</span></div>`).join('')}</div>`;
}

function renderChannel(data) {
  const c = data.channel;
  $('#results').innerHTML = `<div class="report">
    <div class="report-card">
      <div class="score-wrap">
        ${scoreRing(data.score)}
        <div class="report-title" style="margin:0">
          ${c.thumbnail ? `<img class="avatar" src="${c.thumbnail}" alt="${escapeHtml(c.title)}">` : ''}
          <div>
            <h3>${escapeHtml(c.title)}</h3>
            <p>${escapeHtml(c.customUrl || c.id)} • Created ${dateShort(c.publishedAt)}</p>
          </div>
        </div>
      </div>
    </div>
    <div class="metric-grid">
      ${metric('Subscribers', c.hiddenSubscriberCount ? 'Hidden' : n(c.subscribers))}
      ${metric('Total Views', n(c.totalViews))}
      ${metric('Public Videos', n(c.videoCount))}
      ${metric('Growth Score', `${data.score}/100`)}
      ${metric('Avg Recent Views', n(data.metrics.avgViews))}
      ${metric('Avg Engagement', `${data.metrics.avgEngagementRate}%`)}
      ${metric('Avg SEO Score', `${data.metrics.avgSeoScore}/100`)}
      ${metric('Consistency', data.metrics.consistency.label, data.metrics.consistency.avgGapDays ? `${data.metrics.consistency.avgGapDays} days avg gap` : '')}
    </div>
    <div class="two-col">
      <div class="report-card"><h3>Top Keywords</h3>${chips(data.keywords)}</div>
      <div class="report-card"><h3>Growth Recommendations</h3>${recommendations(data.recommendations)}</div>
    </div>
    <div class="report-card"><h3>Best Performing Videos</h3>${videoCards(data.bestVideos)}</div>
    <div class="report-card"><h3>Latest Videos</h3>${videoCards(data.latestVideos)}</div>
  </div>`;
}

function renderVideo(data) {
  const v = data.video;
  const benchmark = data.benchmark;
  $('#results').innerHTML = `<div class="report">
    <div class="report-card">
      <div class="score-wrap">
        ${scoreRing(v.seo.score)}
        <div class="report-title" style="margin:0">
          ${v.thumbnail ? `<img class="avatar" src="${v.thumbnail}" alt="${escapeHtml(v.title)}">` : ''}
          <div>
            <h3><a href="${v.url}" target="_blank">${escapeHtml(v.title)}</a></h3>
            <p>${escapeHtml(v.channelTitle)} • ${dateShort(v.publishedAt)} • ${escapeHtml(v.category)} • ${escapeHtml(v.duration?.type || '')}</p>
          </div>
        </div>
      </div>
    </div>
    <div class="metric-grid">
      ${metric('Views', n(v.views), `${n(v.viewsPerDay)} views/day`)}
      ${metric('Likes', n(v.likes), `${v.likesPer1000} per 1000 views`)}
      ${metric('Comments', n(v.comments), `${v.commentsPer1000} per 1000 views`)}
      ${metric('Engagement', `${v.engagementRate}%`, `${v.likeRate}% like rate`)}
      ${metric('SEO Score', `${v.seo.score}/100`)}
      ${metric('Viral Potential', `${data.viralPotential || 0}/100`, 'velocity + engagement + SEO')}
      ${metric('Duration', v.duration?.label || 'N/A', v.duration?.type || '')}
      ${metric('Age', `${v.ageDays} days`)}
      ${metric('Tags / Hashtags', `${v.tagCount} / ${v.hashtags.length}`)}
    </div>
    ${benchmark ? `<div class="report-card"><h3>Channel Benchmark</h3><div class="metric-grid compact">
      ${metric('Channel Avg Views', n(benchmark.avgChannelViews))}
      ${metric('Performance Index', `${benchmark.performanceIndex}/100`, escapeHtml(benchmark.label))}
      ${metric('Channel Avg Engagement', `${benchmark.avgChannelEngagement}%`)}
      ${metric('Recent Videos Checked', n(benchmark.recentVideos))}
    </div></div>` : ''}
    <div class="two-col">
      <div class="report-card"><h3>SEO Checklist</h3><div class="list">${data.checks.map(item => `<div class="list-item status-${item.status.toLowerCase()}"><strong>${escapeHtml(item.label)}: ${escapeHtml(item.status)}</strong><span>${escapeHtml(item.note)}</span></div>`).join('')}</div></div>
      <div class="report-card"><h3>Keyword Density</h3><div class="list">${data.keywordDensity.map(k => `<div class="list-item"><strong>${escapeHtml(k.keyword)}</strong><span>Used ${k.count} times • ${k.density}% density</span><div class="bar"><i style="--w:${Math.min(k.density * 12, 100)}%"></i></div></div>`).join('')}</div></div>
    </div>
    <div class="two-col">
      <div class="report-card"><h3>Suggested Tags</h3>${chips(data.suggestedTags)}</div>
      <div class="report-card"><h3>Current Hashtags</h3>${chips(v.hashtags)}</div>
    </div>
    <div class="report-card"><h3>Better Title Ideas</h3>${recommendations(data.suggestedTitles)}</div>
    <div class="two-col">
      <div class="report-card"><h3>Priority Action Plan</h3>${recommendations(data.actionPlan || data.suggestions)}</div>
      <div class="report-card"><h3>Hook Ideas / First 30 Seconds</h3>${recommendations(data.hookIdeas || [])}</div>
    </div>
    <div class="two-col">
      <div class="report-card"><h3>Thumbnail Ideas</h3>${recommendations(data.thumbnailIdeas || [])}</div>
      <div class="report-card"><h3>Shorts Cut Ideas</h3>${recommendations(data.shortsIdeas || [])}</div>
    </div>
    <div class="report-card"><h3>Quick Suggestions</h3>${recommendations(data.suggestions)}</div>
    <div class="report-card"><h3>SEO Description Template</h3>${copyBox('Ready template', data.descriptionTemplate)}</div>
  </div>`;
}

function renderViral(data) {
  $('#results').innerHTML = `<div class="report">
    <div class="report-card"><h3>Viral Ideas for “${escapeHtml(data.niche)}”</h3><p style="color:var(--muted)">Region: ${data.region}, Data window: last ${data.days} days</p></div>
    <div class="report-card">
      <h3>Suggested Topics</h3>
      <div class="list">${data.ideas.map((idea, i) => `<div class="list-item">
        <strong>${i + 1}. ${escapeHtml(idea.title)}</strong>
        <span>${escapeHtml(idea.hook)}</span>
        <div class="bar" title="score"><i style="--w:${idea.score}%"></i></div>
        <p>Score: ${idea.score}/100 • ${escapeHtml(idea.reason)}</p>
      </div>`).join('')}</div>
    </div>
    <div class="two-col">
      <div class="report-card"><h3>Hot Keywords</h3>${chips(data.keywords)}</div>
      <div class="report-card"><h3>Reference Videos</h3>${videoCards(data.referenceVideos)}</div>
    </div>
  </div>`;
}

function renderTrending(data) {
  $('#results').innerHTML = `<div class="report">
    <div class="report-card"><h3>Trending Videos</h3><p style="color:var(--muted)">Region: ${data.region} • Category: ${escapeHtml(data.category)} • Results: ${data.videos.length}</p>${data.notice ? `<p class="notice">${escapeHtml(data.notice)}</p>` : ''}</div>
    <div class="metric-grid">
      ${metric('Videos Found', n(data.videos.length))}
      ${metric('Data Source', data.source === 'youtube-chart' ? 'Official Chart' : 'Search Fallback', data.effectiveCategory ? `Effective: ${escapeHtml(data.effectiveCategory)}` : '')}
      ${metric('Top Views', n(data.videos[0]?.views || 0))}
      ${metric('Top Category', escapeHtml(data.categoryBreakdown?.[0]?.category || data.category))}
      ${metric('Keyword Cluster', escapeHtml(data.keywords?.slice(0, 3).map(k => k.keyword).join(', ') || 'N/A'))}
    </div>
    <div class="two-col">
      <div class="report-card"><h3>Trend Insights</h3>${recommendations(data.insights)}</div>
      <div class="report-card"><h3>Trending Keywords</h3>${chips(data.keywords)}</div>
    </div>
    <div class="report-card"><h3>Category Breakdown</h3><div class="list">${(data.categoryBreakdown || []).map(item => `<div class="list-item"><strong>${escapeHtml(item.category)}</strong><span>${item.count} videos • ${n(item.totalViews)} total views</span></div>`).join('')}</div></div>
    <div class="report-card">${videoCards(data.videos)}</div>
  </div>`;
}

function renderCompetitor(data) {
  const comp = data.competitor;
  $('#results').innerHTML = `<div class="report">
    <div class="report-card">
      <div class="score-wrap">${scoreRing(comp.score)}<div><h3>${escapeHtml(comp.channel.title)}</h3><p style="color:var(--muted)">Competitor Growth Score</p></div></div>
    </div>
    <div class="metric-grid">
      ${metric('Subscribers', comp.channel.hiddenSubscriberCount ? 'Hidden' : n(comp.channel.subscribers))}
      ${metric('Avg Views', n(comp.metrics.avgViews))}
      ${metric('Avg Engagement', `${comp.metrics.avgEngagementRate}%`)}
      ${metric('Best Upload Time', data.uploadTiming.bestHour)}
    </div>
    <div class="two-col">
      <div class="report-card"><h3>Winning Patterns</h3>${recommendations(data.patterns)}</div>
      <div class="report-card"><h3>Competitor Keywords</h3>${chips(data.keywords)}</div>
    </div>
    <div class="report-card"><h3>Best Competitor Videos</h3>${videoCards(data.bestVideos)}</div>
  </div>`;
}

function renderNiche(data) {
  const best = data.bestPick;
  $('#results').innerHTML = `<div class="report">
    <div class="report-card"><h3>Niche Opportunities for “${escapeHtml(data.seed)}”</h3><p style="color:var(--muted)">Region: ${data.region} • Format: ${escapeHtml(data.intent || 'all')}</p></div>
    ${best ? `<div class="report-card best-pick"><span class="badge">BEST PICK</span><h3>${escapeHtml(best.niche)}</h3><p>${escapeHtml(best.verdict || '')}</p><div class="metric-grid compact">
      ${metric('Opportunity', `${best.opportunityScore}/100`)}
      ${metric('Demand', `${best.demandScore}/100`)}
      ${metric('Competition', `${best.competitionScore}/100`)}
      ${metric('Freshness', `${best.freshnessScore}/100`)}
    </div></div>` : ''}
    <div class="niche-grid">${data.niches.map((item, i) => `<article class="niche-card">
      <div class="niche-head"><strong>${i + 1}. ${escapeHtml(item.niche)}</strong>${!item.error ? `<span class="pill ${scoreClass(item.opportunityScore)}">${item.opportunityScore}/100</span>` : ''}</div>
      ${item.error ? `<p>${escapeHtml(item.error)}</p>` : `
      <div class="bar"><i style="--w:${item.opportunityScore}%"></i></div>
      <div class="mini-metrics">
        <span>Demand ${item.demandScore}</span><span>Competition ${item.competitionScore}</span><span>Fresh ${item.freshnessScore}</span>
      </div>
      <p><b>Avg Views:</b> ${n(item.avgViews)} • <b>Median:</b> ${n(item.medianViews)} • <b>Eng:</b> ${item.avgEngagementRate}%</p>
      <p><b>Audience:</b> ${escapeHtml(item.audience || '')}</p>
      <p><b>Verdict:</b> ${escapeHtml(item.verdict)}</p>
      <p><b>Content Gap:</b> ${escapeHtml(item.contentGap)}</p>
      <p><b>Monetization:</b> ${escapeHtml(item.monetization)}</p>
      <div class="keyword-cloud small">${(item.keywords || []).map(k => `<span>${escapeHtml(k)}</span>`).join('')}</div>
      <details open><summary>Useful plan</summary>
        <h4>Suggested Formats</h4>${chips(item.suggestedFormats || [])}
        <h4>Content Pillars</h4>${chips(item.contentPillars || [])}
        <h4>Low Competition Angles</h4>${recommendations(item.lowCompetitionAngles || [])}
        <h4>First Week Plan</h4>${recommendations(item.firstWeekPlan || [])}
        <h4>Risk Notes</h4>${recommendations(item.riskNotes || [])}
        <p><b>Upload Plan:</b> ${escapeHtml(item.uploadPlan || '')}</p>
      </details>
      <details><summary>Starter titles + sample videos</summary>${recommendations(item.starterTitles)}${videoCards(item.sampleVideos || [])}</details>`}
    </article>`).join('')}</div>
  </div>`;
}

function renderScore(data) {
  $('#results').innerHTML = `<div class="report">
    <div class="report-card"><div class="score-wrap">${scoreRing(data.score)}<div><h3>${escapeHtml(data.channel.title)}</h3><p style="color:var(--muted)">Overall Growth Score</p></div></div></div>
    <div class="metric-grid">
      ${metric('Title/SEO', `${data.breakdown.titleSeo}/100`)}
      ${metric('Consistency', `${data.breakdown.consistency}/100`)}
      ${metric('Engagement', `${data.breakdown.engagement}/100`)}
      ${metric('Performance', `${data.breakdown.videoPerformance}/100`)}
    </div>
    <div class="report-card"><h3>Action Plan</h3>${recommendations(data.recommendations)}</div>
    <div class="report-card"><h3>Best Videos</h3>${videoCards(data.bestVideos)}</div>
  </div>`;
}

const renderers = { channel: renderChannel, video: renderVideo, viral: renderViral, trending: renderTrending, competitor: renderCompetitor, niche: renderNiche, score: renderScore };

$$('.nav-item').forEach(btn => {
  btn.addEventListener('click', () => {
    const tool = btn.dataset.tool;
    $$('.nav-item').forEach(b => b.classList.toggle('active', b === btn));
    $$('.tool-panel').forEach(panel => panel.classList.toggle('active', panel.id === `tool-${tool}`));
    $('#pageTitle').textContent = titles[tool][0];
    $('#pageSub').textContent = titles[tool][1];
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
});

$$('.tool-form').forEach(form => {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = $('button[type="submit"]', form);
    const endpoint = form.dataset.endpoint;
    const renderer = form.dataset.render;
    const params = new URLSearchParams(new FormData(form));
    setLoading();
    submit.disabled = true;
    try {
      const response = await fetch(`${endpoint}?${params.toString()}`);
      const data = await response.json();
      if (!response.ok || data.ok === false) throw new Error(data.error || 'Report failed');
      renderers[renderer](data);
      reportCount += 1;
      localStorage.setItem('yt_reports', reportCount);
      $('#statTools').textContent = reportCount;
    } catch (error) {
      showError(error);
    } finally {
      submit.disabled = false;
    }
  });
});

async function checkHealth() {
  try {
    const data = await fetch('/api/health').then(r => r.json());
    const box = $('#apiStatus');
    box.classList.toggle('good', data.apiKeyConfigured);
    box.classList.toggle('bad', !data.apiKeyConfigured);
    box.innerHTML = `<span class="pulse"></span><div><strong>${data.apiKeyConfigured ? 'API Ready' : 'API Key Missing'}</strong><small>${data.apiKeyConfigured ? 'Live YouTube data enabled' : 'Add key in .env file'}</small></div>`;
  } catch (_) {
    const box = $('#apiStatus');
    box.classList.add('bad');
    box.innerHTML = `<span class="pulse"></span><div><strong>Server Offline</strong><small>Run npm start</small></div>`;
  }
}

async function loadTrendingCategories() {
  const select = $('#trendingCategory');
  const region = $('#trendingRegion');
  if (!select || !region) return;
  const current = select.value || '0';
  select.disabled = true;
  try {
    const data = await fetch(`/api/video-categories?region=${encodeURIComponent(region.value)}`).then(r => r.json());
    if (data.ok && Array.isArray(data.categories)) {
      select.innerHTML = data.categories.map(cat => `<option value="${escapeAttr(cat.id)}">${escapeHtml(cat.title)}${cat.mode === 'search' ? ' • Search mode' : ''}</option>`).join('');
      select.value = data.categories.some(cat => cat.id === current) ? current : '0';
      toast(data.source === 'youtube-api' ? 'Live categories loaded' : 'Fallback categories loaded');
    }
  } catch (_) {
    toast('Category fallback use ho raha hai');
  } finally {
    select.disabled = false;
  }
}

$('#trendingRegion')?.addEventListener('change', loadTrendingCategories);

$('#copyApi').addEventListener('click', async () => {
  const routes = [
    '/api/channel-analyzer?input=@handle',
    '/api/video-analyzer?input=VIDEO_URL',
    '/api/video-categories?region=IN',
    '/api/viral-topic-finder?niche=AI tools&region=IN',
    '/api/trending-video-finder?region=IN&category=25&maxResults=24',
    '/api/competitor-analyzer?input=@handle',
    '/api/niche-finder?seed=AI tools&region=IN&intent=shorts',
    '/api/growth-score-checker?input=@handle'
  ].join('\n');
  await navigator.clipboard.writeText(routes).catch(() => null);
  toast('API routes copied');
});

document.addEventListener('click', async (event) => {
  const btn = event.target.closest('.copy-btn');
  if (!btn) return;
  await navigator.clipboard.writeText(btn.dataset.copy || '').catch(() => null);
  toast('Copied');
});

checkHealth();
loadTrendingCategories();
