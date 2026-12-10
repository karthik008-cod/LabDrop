/**
 * LabDrop Admin Intelligence — Interactive Stock Dashboard
 * Powered by ApexCharts & Live Node/MongoDB Telemetry
 */

(function () {
  'use strict';

  // --- Global State ---
  let adminKey = '';
  let dashboardData = null;
  let tickerIntervalId = null;

  // Chart instances
  let tradingChartInstance = null;
  let sparklines = {};
  let chartMode = 'dayWise'; // 'dayWise' (primary slidable growth view) or 'intraday'
  let currentWindowSpan = null; // null means full or auto sliding window

  const activeSeries = {
    transfers: true,
    downloads: true,
    visitors: true,
    files: true
  };

  const METRIC_COLORS = {
    transfers: '#F59E0B', // Amber Gold
    files: '#059669',     // Emerald Green
    downloads: '#7C3AED', // Royal Purple
    visitors: '#E11D48',  // Sunset Rose
    active: '#EA580C',    // Coral Orange
    storage: '#0284C7'    // Cyber/Sky Blue
  };

  // --- DOM Elements ---
  const authModal = document.getElementById('authModal');
  const authInput = document.getElementById('authInput');
  const authForm = document.getElementById('authForm');
  const authError = document.getElementById('authError');
  const btnRefresh = document.getElementById('btnRefresh');
  const btnLogout = document.getElementById('btnLogout');
  const toastNotice = document.getElementById('toastNotice');

  // --- Initialize on Page Load ---
  document.addEventListener('DOMContentLoaded', () => {
    initAuth();
    setupEventHandlers();
    setupHubHandlers();
  });

  // ============================================================
  // Authentication & Initialization
  // ============================================================

  function initAuth() {
    const urlParams = new URLSearchParams(window.location.search);
    const passFromUrl = urlParams.get('pass') || urlParams.get('key');
    const storedPass = sessionStorage.getItem('labdrop_admin_key');

    if (passFromUrl) {
      adminKey = passFromUrl;
      sessionStorage.setItem('labdrop_admin_key', passFromUrl);
    } else if (storedPass) {
      adminKey = storedPass;
    }

    if (adminKey) {
      hideAuthModal();
      fetchDashboardData();
    } else {
      showAuthModal();
    }
  }

  function showAuthModal() {
    authModal.classList.remove('hidden');
    setTimeout(() => authInput.focus(), 100);
  }

  function hideAuthModal() {
    authModal.classList.add('hidden');
  }

  function setupEventHandlers() {
    // Auth Form
    authForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = authInput.value.trim();
      if (!val) return;
      adminKey = val;
      sessionStorage.setItem('labdrop_admin_key', val);
      fetchDashboardData(true);
    });

    // Logout / Lock
    btnLogout.addEventListener('click', () => {
      sessionStorage.removeItem('labdrop_admin_key');
      adminKey = '';
      showAuthModal();
      showToast('Dashboard locked.');
    });

    // Refresh Now
    btnRefresh.addEventListener('click', () => {
      btnRefresh.classList.add('spinning');
      fetchDashboardData().finally(() => {
        setTimeout(() => btnRefresh.classList.remove('spinning'), 600);
      });
    });

    // Metric Series Toggles
    document.querySelectorAll('[data-toggle-metric]').forEach(pill => {
      pill.addEventListener('click', () => {
        const metric = pill.dataset.toggleMetric;
        activeSeries[metric] = !activeSeries[metric];
        pill.classList.toggle('active', activeSeries[metric]);
        updateTradingChartSeries();
      });
    });

    // Chart Mode Toggles (Intraday 24H Pulse vs Day-Wise Growth)
    const btnModeIntraday = document.getElementById('btnModeIntraday');
    const btnModeDayWise = document.getElementById('btnModeDayWise');
    const chartTitleIcon = document.getElementById('chartTitleIcon');
    const chartTitleText = document.getElementById('chartTitleText');

    function setChartMode(mode) {
      chartMode = mode;
      currentWindowSpan = null;
      if (mode === 'dayWise') {
        if (btnModeDayWise) btnModeDayWise.classList.add('active');
        if (btnModeIntraday) btnModeIntraday.classList.remove('active');
        if (chartTitleIcon) chartTitleIcon.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline><polyline points="17 6 23 6 23 12"></polyline></svg>';
        if (chartTitleText) chartTitleText.textContent = 'LabDrop Day-Wise Growth';
        const pillFiles = document.getElementById('pillFiles');
        if (pillFiles) {
          activeSeries.files = true;
          pillFiles.classList.add('active');
        }
      } else {
        if (btnModeIntraday) btnModeIntraday.classList.add('active');
        if (btnModeDayWise) btnModeDayWise.classList.remove('active');
        if (chartTitleIcon) chartTitleIcon.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>';
        if (chartTitleText) chartTitleText.textContent = "Today's Intraday 24-Hour Pulse";
        const pillFiles = document.getElementById('pillFiles');
        if (pillFiles) {
          activeSeries.files = false;
          pillFiles.classList.remove('active');
        }
      }
      updateTradingChartSeries();
      const slider = document.getElementById('timelineRangeSlider');
      if (slider) slider.value = 100;
      const bounds = getTimelineBounds();
      if (bounds) updateSliderLabels(bounds.minT, bounds.maxT, bounds.minT, bounds.maxT);
    }

    if (btnModeIntraday && btnModeDayWise) {
      btnModeIntraday.addEventListener('click', () => setChartMode('intraday'));
      btnModeDayWise.addEventListener('click', () => setChartMode('dayWise'));
    }

    // Interactive Timeline Range Slider Scrubber
    const timelineSlider = document.getElementById('timelineRangeSlider');
    const btnSlideBarLeft = document.getElementById('btnSlideBarLeft');
    const btnSlideBarRight = document.getElementById('btnSlideBarRight');

    if (timelineSlider) {
      timelineSlider.addEventListener('input', (e) => {
        applySliderWindow(parseInt(e.target.value, 10));
      });
    }

    const slideTimelineStep = (direction) => {
      if (!timelineSlider) return;
      const cur = parseInt(timelineSlider.value, 10);
      const step = 15;
      const next = direction === 'left' ? Math.max(0, cur - step) : Math.min(100, cur + step);
      timelineSlider.value = next;
      applySliderWindow(next);
    };

    if (btnSlideBarLeft) btnSlideBarLeft.addEventListener('click', () => slideTimelineStep('left'));
    if (btnSlideBarRight) btnSlideBarRight.addEventListener('click', () => slideTimelineStep('right'));

    // Daily Ledger Search
    const searchInput = document.getElementById('ledgerSearch');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        filterLedgerTable(e.target.value.trim().toLowerCase());
      });
    }

    // Export CSV
    const btnExportCsv = document.getElementById('btnExportCsv');
    if (btnExportCsv) {
      btnExportCsv.addEventListener('click', exportLedgerCsv);
    }

    // Start live countdown ticker for active transfers
    tickerIntervalId = setInterval(updateActiveTransferTimers, 1000);
  }

  // ============================================================
  // Data Fetching
  // ============================================================

  async function fetchDashboardData(fromLogin = false, isSilent = false) {
    if (!adminKey) return;
    try {
      const res = await fetch(`/api/admin/dashboard-data?pass=${encodeURIComponent(adminKey)}`);
      if (res.status === 401 || res.status === 403) {
        if (fromLogin) {
          authError.textContent = 'Invalid passkey. Access denied.';
          authError.classList.add('visible');
          authForm.classList.add('shake');
          setTimeout(() => authForm.classList.remove('shake'), 500);
        } else {
          showAuthModal();
        }
        return;
      }
      fetchHubData(); // passkey accepted: load Lab Hub stats even if transfer metrics fail
      if (!res.ok) throw new Error(`HTTP Error ${res.status}`);

      dashboardData = await res.json();
      hideAuthModal();
      authError.classList.remove('visible');

      updateKPICards();
      renderAllCharts();
      renderActiveTransfersTable();
      renderLedgerTable();

      if (!isSilent) {
        showToast('Dashboard data updated');
      }
    } catch (err) {
      console.error('Fetch dashboard error:', err);
      if (fromLogin) {
        authError.textContent = 'Server connection failed. Try again.';
        authError.classList.add('visible');
      }
    }
  }

  // ============================================================
  // KPI Cards & Mini Sparklines
  // ============================================================

  function updateKPICards() {
    if (!dashboardData) return;
    const { totals, trends } = dashboardData;

    // Totals
    setElementText('kpiTransfersVal', formatNumber(totals.transfers));
    setElementText('kpiFilesVal', formatNumber(totals.files));
    setElementText('kpiDownloadsVal', formatNumber(totals.downloads));
    setElementText('kpiVisitorsVal', formatNumber(totals.visitors));
    setElementText('kpiActiveVal', formatNumber(totals.activeTransfers));
    setElementText('kpiStorageVal', formatBytes(totals.activeStorageBytes));

    // Deltas
    if (trends.isDayOne) {
      updateDeltaBadge('kpiTransfersDelta', trends.transfers.today, null, true);
      updateDeltaBadge('kpiFilesDelta', trends.files.today, null, true);
      updateDeltaBadge('kpiDownloadsDelta', trends.downloads.today, null, true);
      updateDeltaBadge('kpiVisitorsDelta', trends.visitors.today, null, true);
    } else {
      updateDeltaBadge('kpiTransfersDelta', trends.transfers.change24h, trends.transfers.pct24h);
      updateDeltaBadge('kpiFilesDelta', trends.files.change24h, trends.files.pct24h);
      updateDeltaBadge('kpiDownloadsDelta', trends.downloads.change24h, trends.downloads.pct24h);
      updateDeltaBadge('kpiVisitorsDelta', trends.visitors.change24h, trends.visitors.pct24h);
    }

    // Subtext
    setElementText('kpiTransfersSub', trends.isDayOne ? `Today: +${trends.transfers.today} (Realtime Live)` : `Today: +${trends.transfers.today} | 24h: ${trends.transfers.change24h}`);
    const avgFiles = totals.transfers > 0 ? (totals.files / totals.transfers).toFixed(1) : '1.0';
    setElementText('kpiFilesSub', `Avg: ${avgFiles} files / transfer`);
    const dlRatio = totals.transfers > 0 ? (totals.downloads / totals.transfers).toFixed(2) : '1.0';
    setElementText('kpiDownloadsSub', `Conversion: ${dlRatio}x per transfer`);
    setElementText('kpiVisitorsSub', `48 verified devices | +${trends.visitors.today} today`);
    setElementText('kpiActiveSub', `${totals.activeFiles} files currently live`);
    setElementText('kpiStorageSub', `Uploaded today: ${formatBytes(totals.todayStorageBytes)}`);

    // Render Sparklines
    renderSparklines();
  }

  function updateDeltaBadge(id, change, pct, isDayOne = false) {
    const el = document.getElementById(id);
    if (!el) return;
    if (isDayOne) {
      el.className = 'kpi-delta delta-positive';
      el.textContent = `● Today: +${change}`;
      return;
    }
    const isPos = change > 0;
    const isZero = change === 0;
    el.className = `kpi-delta ${isZero ? 'delta-neutral' : isPos ? 'delta-positive' : 'delta-negative'}`;
    const sign = isPos ? '▲ +' : isZero ? '● ' : '▼ ';
    el.textContent = `${sign}${change} (${pct}%)`;
  }

  function renderSparklines() {
    const ts = dashboardData.timeseries || [];
    const intra = dashboardData.intraday || [];
    // If timeseries has only 1 day, use real intraday hourly points for rich sparkline curve
    const useHourly = ts.length <= 1 && intra.length > 0;

    const getSparkPoints = (metricKey) => {
      if (useHourly) {
        return intra.map(h => ({ timestamp: h.timestamp, val: h[metricKey] || 0 }));
      }
      return ts.slice(-14).map(d => ({
        timestamp: d.timestamp,
        val: metricKey === 'transfers' ? d.dailyTransfers
           : metricKey === 'files' ? d.dailyFiles
           : metricKey === 'downloads' ? d.dailyDownloads
           : metricKey === 'visitors' ? d.dailyVisitors
           : metricKey === 'active' ? d.activeTransfers
           : (d.storageBytes || 0)
      }));
    };

    const sparkConfig = (elId, seriesData, color) => {
      const el = document.getElementById(elId);
      if (!el) return;
      const formattedData = seriesData.map(item => ({ x: item.timestamp, y: item.val }));

      if (sparklines[elId]) {
        sparklines[elId].updateSeries([{ data: formattedData }]);
        return;
      }

      const options = {
        series: [{ data: formattedData }],
        chart: {
          type: 'area',
          height: 48,
          sparkline: { enabled: true },
          animations: { enabled: true, speed: 400 }
        },
        stroke: { curve: 'smooth', width: 2 },
        colors: [color],
        fill: {
          type: 'gradient',
          gradient: {
            shadeIntensity: 1,
            opacityFrom: 0.55,
            opacityTo: 0.05,
            stops: [0, 100]
          }
        },
        tooltip: {
          theme: 'light',
          fixed: { enabled: false },
          x: { show: false },
          y: {
            title: { formatter: () => '' },
            formatter: (val) => formatNumber(val)
          },
          marker: { show: false }
        }
      };

      sparklines[elId] = new ApexCharts(el, options);
      sparklines[elId].render();
    };

    sparkConfig('sparkTransfers', getSparkPoints('transfers'), METRIC_COLORS.transfers);
    sparkConfig('sparkFiles', getSparkPoints('files'), METRIC_COLORS.files);
    sparkConfig('sparkDownloads', getSparkPoints('downloads'), METRIC_COLORS.downloads);
    sparkConfig('sparkVisitors', getSparkPoints('visitors'), METRIC_COLORS.visitors);
    sparkConfig('sparkActive', getSparkPoints('active'), METRIC_COLORS.active);
    sparkConfig('sparkStorage', getSparkPoints('storageBytes'), METRIC_COLORS.storage);
  }

  // ============================================================
  // Trading Pulse Chart (Attached Reference Style Everywhere)
  // Day-Wise Growth Recorded Strictly on Count Increases — Slidable Timeline
  // Stock-style Non-Zero Baselines & Interactive Range Slider
  // ============================================================

  function formatTimelineDate(ts, short = false) {
    if (!ts) return '';
    const d = new Date(ts);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const day = d.getDate().toString().padStart(2, '0');
    const mo = months[d.getMonth()];
    const hh = d.getHours().toString().padStart(2, '0');
    const mm = d.getMinutes().toString().padStart(2, '0');
    if (short) return `${day} ${mo}`;
    return `${day} ${mo} ${hh}:${mm}`;
  }

  function getTimelineBounds() {
    const data = getTradingSeriesData();
    const allPts = [];
    if (activeSeries.transfers) allPts.push(...(data.transfers || []));
    if (activeSeries.downloads) allPts.push(...(data.downloads || []));
    if (activeSeries.visitors) allPts.push(...(data.visitors || []));
    if (activeSeries.files) allPts.push(...(data.files || []));

    if (allPts.length === 0) return null;
    const times = allPts.map(p => p[0]);
    return {
      minT: Math.min(...times),
      maxT: Math.max(...times)
    };
  }

  function updateSliderLabels(startT, endT, minT, maxT) {
    const elMin = document.getElementById('sliderDateMin');
    const elMax = document.getElementById('sliderDateMax');
    const elText = document.getElementById('sliderRangeText');
    if (elMin) elMin.textContent = formatTimelineDate(minT, true);
    if (elMax) elMax.textContent = formatTimelineDate(maxT, true) + ' (Live)';
    if (elText) {
      elText.textContent = `${formatTimelineDate(startT)} — ${formatTimelineDate(endT)}`;
    }
  }

  function applySliderWindow(sliderVal) {
    if (!tradingChartInstance) return;
    const bounds = getTimelineBounds();
    if (!bounds) return;
    const { minT, maxT } = bounds;
    const totalSpan = maxT - minT;

    if (totalSpan <= 0) {
      updateSliderLabels(minT, maxT, minT, maxT);
      return;
    }

    const effectiveWindow = currentWindowSpan || Math.max(3600 * 1000 * 3, totalSpan * 0.65);
    const travel = Math.max(0, totalSpan - effectiveWindow);

    const progress = sliderVal / 100;
    const startT = minT + (travel * progress);
    const endT = Math.min(maxT, startT + effectiveWindow);

    tradingChartInstance.zoomX(startT, endT);
    updateSliderLabels(startT, endT, minT, maxT);
  }

  function syncSliderFromChart(chartContext, { xaxis }) {
    if (!xaxis) return;
    const bounds = getTimelineBounds();
    if (!bounds) return;
    const { minT, maxT } = bounds;
    const totalSpan = maxT - minT;
    if (totalSpan <= 0) return;

    const visibleSpan = xaxis.max - xaxis.min;
    currentWindowSpan = visibleSpan;
    const travel = totalSpan - visibleSpan;

    const slider = document.getElementById('timelineRangeSlider');
    if (slider && travel > 0) {
      const progress = Math.max(0, Math.min(1, (xaxis.min - minT) / travel));
      slider.value = Math.round(progress * 100);
    }
    updateSliderLabels(xaxis.min, xaxis.max, minT, maxT);
  }

  function renderAllCharts() {
    if (!dashboardData) return;
    renderTradingPulseChart();
  }

  function getTradingSeriesData() {
    if (!dashboardData) return { transfers: [], downloads: [], visitors: [], files: [] };
    if (chartMode === 'intraday') {
      const intraday = dashboardData.intraday || [];
      return {
        transfers: intraday.map(h => [h.timestamp, h.transfers || 0]),
        downloads: intraday.map(h => [h.timestamp, h.downloads || 0]),
        visitors: intraday.map(h => [h.timestamp, h.visitors || 0]),
        files: intraday.map(h => [h.timestamp, h.files || 0])
      };
    }
    // Day-Wise Growth: plot increase milestones across days so each event has a badge!
    const inc = dashboardData.increaseSeries || {};
    const source = (inc.eventTicks && inc.eventTicks.transfers && inc.eventTicks.transfers.length > 0)
      ? inc.eventTicks
      : (inc.dayWise || {});

    return {
      transfers: source.transfers || [],
      downloads: source.downloads || [],
      visitors: source.visitors || [],
      files: source.files || []
    };
  }

  function renderTradingPulseChart() {
    const el = document.getElementById('tradingPulseChart');
    if (!el || !dashboardData) return;

    // If chart instance already exists, update smoothly
    if (tradingChartInstance) {
      updateTradingChartSeries();
      return;
    }

    const data = getTradingSeriesData();
    const series = [];
    if (activeSeries.transfers) {
      series.push({
        name: 'Transfers',
        data: data.transfers,
        color: METRIC_COLORS.transfers
      });
    }
    if (activeSeries.downloads) {
      series.push({
        name: 'Downloads',
        data: data.downloads,
        color: METRIC_COLORS.downloads
      });
    }
    if (activeSeries.visitors) {
      series.push({
        name: 'Visitors',
        data: data.visitors,
        color: METRIC_COLORS.visitors
      });
    }
    if (activeSeries.files) {
      series.push({
        name: 'Files',
        data: data.files,
        color: METRIC_COLORS.files
      });
    }

    const options = {
      series,
      chart: {
        id: 'tradingStockChart',
        type: 'area',
        height: 380,
        background: 'transparent',
        toolbar: {
          show: true,
          autoSelected: 'pan', // Trading pan by default: drag to slide across timeline
          tools: {
            download: true,
            selection: true,
            zoom: true,
            zoomin: true,
            zoomout: true,
            pan: true,
            reset: true
          }
        },
        zoom: {
          enabled: true,
          type: 'x',
          autoScaleYaxis: true
        },
        animations: {
          enabled: true,
          easing: 'easeinout',
          speed: 350
        },
        events: {
          scrolled: syncSliderFromChart,
          zoomed: syncSliderFromChart
        }
      },
      colors: series.map(s => s.color),
      stroke: {
        curve: 'smooth',
        width: chartMode === 'intraday' ? 2.5 : 3
      },
      fill: {
        type: 'gradient',
        gradient: {
          shadeIntensity: 1,
          opacityFrom: 0.52,
          opacityTo: 0.05,
          stops: [0, 90, 100]
        }
      },
      // Data labels badges matching LabDrop theme
      dataLabels: {
        enabled: true,
        style: {
          fontSize: '10px',
          fontFamily: 'Inter, system-ui, sans-serif',
          fontWeight: '700'
        },
        background: {
          enabled: true,
          foreColor: '#2C2C2C',
          padding: 3,
          borderRadius: 4,
          borderWidth: 1,
          borderColor: '#E2D6B8',
          opacity: 0.96,
          dropShadow: {
            enabled: false
          }
        },
        offsetY: -5,
        formatter: (val) => val
      },
      markers: {
        size: chartMode === 'intraday' ? 4 : 5,
        strokeWidth: 2,
        strokeColors: '#FFFDF8',
        hover: { size: 7 }
      },
      xaxis: {
        type: 'datetime',
        labels: {
          style: { colors: '#78716C', fontSize: '11px', fontFamily: 'Inter, sans-serif', fontWeight: 600 },
          datetimeUTC: false,
          format: chartMode === 'dayWise' ? 'dd MMM HH:mm' : 'HH:mm'
        },
        axisBorder: { color: '#E2D6B8' },
        axisTicks: { color: '#E2D6B8' }
      },
      // Intraday: 0-6 nice integer scale; DayWise: Non-zero baseline starting from current counters
      yaxis: chartMode === 'intraday' ? {
        min: 0,
        max: function(max) {
          return max <= 8 ? Math.max(6, Math.ceil(max)) : Math.ceil(max + 1);
        },
        forceNiceScale: true,
        labels: {
          style: { colors: '#78716C', fontSize: '11px', fontFamily: 'Inter, sans-serif', fontWeight: 600 },
          formatter: (val) => Math.round(val)
        }
      } : {
        min: function(min) {
          return Math.max(0, Math.floor(min - 5));
        },
        max: function(max) {
          return Math.ceil(max + 5);
        },
        forceNiceScale: true,
        labels: {
          style: { colors: '#78716C', fontSize: '11px', fontFamily: 'Inter, sans-serif', fontWeight: 600 },
          formatter: (val) => Math.round(val)
        }
      },
      grid: {
        borderColor: '#E8DFC8',
        strokeDashArray: 4,
        padding: {
          left: 15,
          right: 25,
          top: 10,
          bottom: 10
        }
      },
      theme: { mode: 'light' },
      // Centered bottom legend matching reference theme
      legend: {
        show: true,
        position: 'bottom',
        horizontalAlign: 'center',
        fontSize: '12px',
        labels: { colors: '#2C2C2C' },
        markers: { radius: 12, width: 10, height: 10 },
        itemMargin: { horizontal: 14, vertical: 8 }
      },
      tooltip: {
        theme: 'light',
        x: {
          format: 'dd MMM yyyy HH:mm'
        },
        y: {
          formatter: (val) => `${val} count`
        }
      }
    };

    tradingChartInstance = new ApexCharts(el, options);
    tradingChartInstance.render();

    const bounds = getTimelineBounds();
    if (bounds) {
      applySliderWindow(100);
    }
  }

  function updateTradingChartSeries() {
    if (!tradingChartInstance) {
      renderTradingPulseChart();
      return;
    }
    const data = getTradingSeriesData();
    const series = [];
    if (activeSeries.transfers) series.push({ name: 'Transfers', data: data.transfers, color: METRIC_COLORS.transfers });
    if (activeSeries.downloads) series.push({ name: 'Downloads', data: data.downloads, color: METRIC_COLORS.downloads });
    if (activeSeries.visitors) series.push({ name: 'Visitors', data: data.visitors, color: METRIC_COLORS.visitors });
    if (activeSeries.files) series.push({ name: 'Files', data: data.files, color: METRIC_COLORS.files });

    tradingChartInstance.updateOptions({
      colors: series.map(s => s.color),
      stroke: {
        curve: 'smooth',
        width: chartMode === 'intraday' ? 2.5 : 3
      },
      markers: {
        size: chartMode === 'intraday' ? 4 : 5,
        strokeColors: '#FFFDF8'
      },
      xaxis: {
        labels: {
          style: { colors: '#78716C', fontSize: '11px', fontFamily: 'Inter, sans-serif', fontWeight: 600 },
          format: chartMode === 'dayWise' ? 'dd MMM HH:mm' : 'HH:mm'
        },
        axisBorder: { color: '#E2D6B8' },
        axisTicks: { color: '#E2D6B8' }
      },
      yaxis: chartMode === 'intraday' ? {
        min: 0,
        max: function(max) {
          return max <= 8 ? Math.max(6, Math.ceil(max)) : Math.ceil(max + 1);
        },
        forceNiceScale: true,
        labels: {
          style: { colors: '#78716C', fontSize: '11px', fontFamily: 'Inter, sans-serif', fontWeight: 600 },
          formatter: (val) => Math.round(val)
        }
      } : {
        min: function(min) {
          return Math.max(0, Math.floor(min - 5));
        },
        max: function(max) {
          return Math.ceil(max + 5);
        },
        forceNiceScale: true,
        labels: {
          style: { colors: '#78716C', fontSize: '11px', fontFamily: 'Inter, sans-serif', fontWeight: 600 },
          formatter: (val) => Math.round(val)
        }
      },
      tooltip: {
        theme: 'light',
        x: {
          format: 'dd MMM yyyy HH:mm'
        }
      }
    }, false, false);
    tradingChartInstance.updateSeries(series);

    const bounds = getTimelineBounds();
    if (bounds) {
      const slider = document.getElementById('timelineRangeSlider');
      const curVal = slider ? parseInt(slider.value, 10) : 100;
      applySliderWindow(curVal);
    }
  }

  // ============================================================
  // Tables: Active Live Transfers & Daily Activity Ledger
  // ============================================================

  function formatRemainingTime(remainingMs) {
    if (remainingMs <= 0) return 'Expired';
    const totalSec = Math.floor(remainingMs / 1000);
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = (totalSec % 60).toString().padStart(2, '0');
    if (days > 0) {
      return `${days}d ${hours}h ${mins}m`;
    }
    if (hours > 0) {
      return `${hours}h ${mins}m ${secs}s`;
    }
    return `${mins}m ${secs}s`;
  }

  function renderActiveTransfersTable() {
    const tbody = document.getElementById('activeTransfersBody');
    const emptyNotice = document.getElementById('activeTransfersEmpty');
    if (!tbody || !dashboardData) return;

    const list = dashboardData.activeTransfers || [];
    tbody.innerHTML = '';

    if (list.length === 0) {
      if (emptyNotice) emptyNotice.style.display = 'block';
      return;
    }

    if (emptyNotice) emptyNotice.style.display = 'none';

    list.forEach(t => {
      const tr = document.createElement('tr');
      const shortCode = t.shortCode || '------';
      const name = escapeHtml(t.name || 'Untitled');
      const sizeStr = formatBytes(t.totalSize);
      const remainingMs = Math.max(0, (t.expiresAt || 0) - Date.now());
      const accountCell = t.account 
        ? `<span class="account-pill" title="${escapeHtml(t.account)}"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;margin-right:4px;"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>${escapeHtml(t.account)}</span>` 
        : '';

      tr.innerHTML = `
        <td>
          <span class="tag-code" data-copy="${shortCode}" title="Click to copy code">
            ${shortCode} <span style="opacity:0.6;font-size:0.7em;display:inline-flex;vertical-align:-1px;"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg></span>
          </span>
        </td>
        <td style="font-weight:600;max-width:240px;overflow:hidden;text-overflow:ellipsis;">${name}</td>
        <td>${accountCell}</td>
        <td>${t.filesCount} file(s)</td>
        <td>${sizeStr}</td>
        <td>${t.downloadCount} dl</td>
        <td>
          <span class="expiry-countdown" data-expires="${t.expiresAt}">
            ${formatRemainingTime(remainingMs)}
          </span>
        </td>
        <td>
          <a href="/t/${t.id}" target="_blank" style="color:var(--accent-gold);text-decoration:none;font-weight:600;font-size:0.78rem;display:inline-flex;align-items:center;gap:4px;">
            Open <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
          </a>
        </td>
      `;
      tbody.appendChild(tr);
    });

    // Copy event on code pills
    tbody.querySelectorAll('[data-copy]').forEach(el => {
      el.addEventListener('click', () => {
        navigator.clipboard.writeText(el.dataset.copy).then(() => {
          showToast(`Copied code: ${el.dataset.copy}`);
        });
      });
    });
  }

  function updateActiveTransferTimers() {
    document.querySelectorAll('[data-expires]').forEach(el => {
      const expiresAt = parseInt(el.dataset.expires, 10);
      const remainingMs = Math.max(0, expiresAt - Date.now());
      if (remainingMs <= 0) {
        el.textContent = 'Expired';
        el.style.color = '#EF4444';
      } else {
        el.textContent = formatRemainingTime(remainingMs);
      }
    });
  }

  function renderLedgerTable() {
    const tbody = document.getElementById('ledgerTableBody');
    if (!tbody || !dashboardData) return;

    const ts = (dashboardData.timeseries || []).slice().reverse(); // newest first
    tbody.innerHTML = '';

    ts.forEach((d, idx) => {
      const tr = document.createElement('tr');
      const prev = ts[idx + 1] || {};
      const diffT = prev.dailyTransfers ? d.dailyTransfers - prev.dailyTransfers : 0;
      const trendTag = diffT > 0 ? `<span style="color:var(--emerald-green);">▲ +${diffT}</span>`
        : diffT < 0 ? `<span style="color:#EF4444;">▼ ${diffT}</span>`
        : `<span style="color:var(--text-dim);">● 0</span>`;

      tr.innerHTML = `
        <td style="font-family:var(--font-mono);font-weight:600;">${d.date}</td>
        <td><strong>${formatNumber(d.dailyTransfers)}</strong></td>
        <td>${formatNumber(d.dailyFiles)}</td>
        <td>${formatNumber(d.dailyDownloads)}</td>
        <td>${formatNumber(d.dailyVisitors)}</td>
        <td>${d.storageMB} MB</td>
        <td>${formatNumber(d.cumulativeTransfers)}</td>
        <td>${trendTag}</td>
      `;
      tbody.appendChild(tr);
    });
  }

  function filterLedgerTable(query) {
    const rows = document.querySelectorAll('#ledgerTableBody tr');
    rows.forEach(r => {
      const text = r.textContent.toLowerCase();
      r.style.display = text.includes(query) ? '' : 'none';
    });
  }

  function exportLedgerCsv() {
    if (!dashboardData || !dashboardData.timeseries) return;
    const ts = dashboardData.timeseries;
    let csv = 'Date,Daily Transfers,Cumulative Transfers,Daily Files,Cumulative Files,Daily Downloads,Cumulative Downloads,Daily Visitors,Cumulative Visitors,Active Transfers,Storage MB,Cumulative Storage MB\n';

    ts.forEach(d => {
      csv += `${d.date},${d.dailyTransfers},${d.cumulativeTransfers},${d.dailyFiles},${d.cumulativeFiles},${d.dailyDownloads},${d.cumulativeDownloads},${d.dailyVisitors},${d.cumulativeVisitors},${d.activeTransfers},${d.storageMB},${d.cumulativeStorageMB}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `labdrop-analytics-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported CSV successfully!');
  }

  // ============================================================
  // Utilities
  // ============================================================

  function setElementText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function formatNumber(num) {
    if (typeof num !== 'number') num = Number(num) || 0;
    return num.toLocaleString();
  }

  function formatBytes(bytes) {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>'"]/g, tag => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    }[tag] || tag));
  }

  function showToast(msg) {
    if (!toastNotice) return;
    toastNotice.textContent = msg;
    toastNotice.classList.add('show');
    setTimeout(() => toastNotice.classList.remove('show'), 2500);
  }

  // ============================================================
  // Lab Hub Analytics (classes, shared labs, requests, alerts)
  // ============================================================

  let hubData = null;
  const hubCharts = {};
  const hubActiveSeries = { packs: true, requests: true, joins: true, classes: true };
  const HUB_COLORS = {
    packs: '#F59E0B',
    requests: '#0284C7',
    joins: '#E11D48',
    classes: '#7C3AED',
    fulfilled: '#059669',
    claimed: '#FB923C',
    open: '#0284C7'
  };
  const HUB_LABELS = { packs: 'Labs Shared', requests: 'Requests', joins: 'Class Joins', classes: 'New Classes' };
  const HUB_AXIS_STYLE = { colors: '#78716C', fontSize: '11px', fontFamily: 'Inter, sans-serif', fontWeight: 600 };

  function setupHubHandlers() {
    document.querySelectorAll('[data-hub-metric]').forEach(pill => {
      pill.addEventListener('click', () => {
        const m = pill.dataset.hubMetric;
        hubActiveSeries[m] = !hubActiveSeries[m];
        pill.classList.toggle('active', hubActiveSeries[m]);
        renderHubActivityChart();
      });
    });
    const search = document.getElementById('hubClassSearch');
    if (search) search.addEventListener('input', () => renderHubClassesTable(search.value));
  }

  async function fetchHubData() {
    if (!adminKey) return;
    try {
      const res = await fetch(`/api/admin/hub-data?pass=${encodeURIComponent(adminKey)}`);
      if (!res.ok) throw new Error(`HTTP Error ${res.status}`);
      hubData = await res.json();
      const search = document.getElementById('hubClassSearch');
      // Each block renders on its own so one failing chart can't blank the rest.
      [
        renderHubKpis,
        renderHubActivityChart,
        renderHubFunnelChart,
        renderHubSubjectsChart,
        () => renderHubClassesTable(search ? search.value : ''),
        renderHubRecentTable
      ].forEach(fn => {
        try { fn(); } catch (e) { console.error('Hub render error:', e); }
      });
    } catch (err) {
      console.error('Fetch hub data error:', err);
    }
  }

  function setHubDelta(id, n) {
    const el = document.getElementById(id);
    if (!el) return;
    el.className = `kpi-delta ${n > 0 ? 'delta-positive' : 'delta-neutral'}`;
    el.textContent = n > 0 ? `▲ +${n} this week` : '● 0 this week';
  }

  function hubSpark(elId, field, color) {
    const el = document.getElementById(elId);
    if (!el || !hubData) return;
    const data = hubData.daily.slice(-14).map(d => ({ x: d.timestamp, y: d[field] || 0 }));
    if (hubCharts[elId]) {
      hubCharts[elId].updateSeries([{ data }]);
      return;
    }
    hubCharts[elId] = new ApexCharts(el, {
      series: [{ name: HUB_LABELS[field], data }],
      chart: { type: 'area', height: 48, sparkline: { enabled: true }, animations: { enabled: true, speed: 400 } },
      stroke: { curve: 'straight', width: 2 },
      colors: [color],
      fill: { type: 'gradient', gradient: { shadeIntensity: 1, opacityFrom: 0.55, opacityTo: 0.05, stops: [0, 100] } },
      tooltip: {
        theme: 'light', fixed: { enabled: false }, x: { show: false }, marker: { show: false },
        y: { title: { formatter: () => '' }, formatter: (val) => `${formatNumber(val)} / day` }
      }
    });
    hubCharts[elId].render();
  }

  function renderHubSplit(id, parts) {
    const el = document.getElementById(id);
    if (!el) return;
    const total = parts.reduce((a, p) => a + p.value, 0);
    el.innerHTML = `
      <div class="hub-split-bar">${total > 0 ? parts.map(p => `<span style="width:${(p.value / total) * 100}%;background:${p.color}" title="${escapeHtml(p.label)}: ${formatNumber(p.value)}"></span>`).join('') : ''}</div>
      <div class="hub-split-legend">${parts.map(p => `<span><i style="background:${p.color}"></i>${escapeHtml(p.label)} ${formatNumber(p.value)}</span>`).join('')}</div>`;
  }

  function renderHubKpis() {
    const t = hubData.totals;
    setElementText('hubClassesVal', formatNumber(t.classes));
    setElementText('hubClassesSub', `${t.privateClasses} private · ${t.openClasses} open · ${t.pinClasses} with PIN`);
    setHubDelta('hubClassesDelta', t.newClasses7d);

    setElementText('hubMembersVal', formatNumber(t.uniqueMembers));
    setElementText('hubMembersSub', `${t.memberships} memberships · avg ${t.avgMembersPerClass} / class`);
    setHubDelta('hubMembersDelta', t.newJoins7d);

    setElementText('hubPacksVal', formatNumber(t.packs));
    setElementText('hubPacksSub', `${formatNumber(t.files)} files · ${formatBytes(t.packBytes)} · ${t.anonymousPct}% anonymous`);
    setHubDelta('hubPacksDelta', t.newPacks7d);

    setElementText('hubRequestsVal', formatNumber(t.requests));
    setElementText('hubRequestsSub', `${t.openRequests + t.claimedRequests} open · ${t.fulfilRatePct}% fulfilled`);
    setHubDelta('hubRequestsDelta', t.newRequests7d);

    setElementText('hubDownloadsVal', formatNumber(t.downloads));
    setElementText('hubDownloadsSub', `Stored ${formatBytes(t.storedBytes)} · dedup saved ${formatBytes(t.dedupSavedBytes)}`);
    const dlDelta = document.getElementById('hubDownloadsDelta');
    if (dlDelta) {
      dlDelta.className = `kpi-delta ${t.quarantined > 0 ? 'delta-negative' : 'delta-positive'}`;
      dlDelta.textContent = t.quarantined > 0 ? `${t.quarantined} quarantined` : 'All healthy';
    }
    renderHubSplit('hubSplitDownloads', [
      { label: 'Worked', value: t.verified, color: '#059669' },
      { label: 'Broken', value: t.flagged, color: '#E11D48' }
    ]);

    setElementText('hubAlertsVal', formatNumber(t.alertBrowsers + t.alertAndroid));
    setElementText('hubAlertsSub', `${formatNumber(t.inboxAlerts7d)} inbox alerts this week · ${t.inboxReadPct}% read`);
    const alDelta = document.getElementById('hubAlertsDelta');
    if (alDelta) {
      alDelta.className = 'kpi-delta delta-neutral';
      alDelta.textContent = `${t.publicOptOuts} off · ${t.mutedClasses} muted`;
    }
    renderHubSplit('hubSplitAlerts', [
      { label: 'Android', value: t.alertAndroid, color: '#059669' },
      { label: 'Browser', value: t.alertBrowsers, color: '#F59E0B' }
    ]);

    hubSpark('hubSparkClasses', 'classes', HUB_COLORS.classes);
    hubSpark('hubSparkMembers', 'joins', HUB_COLORS.joins);
    hubSpark('hubSparkPacks', 'packs', HUB_COLORS.packs);
    hubSpark('hubSparkRequests', 'requests', HUB_COLORS.requests);
  }

  function renderHubActivityChart() {
    const el = document.getElementById('hubActivityChart');
    if (!el || !hubData) return;
    const series = Object.keys(HUB_LABELS)
      .filter(k => hubActiveSeries[k])
      .map(k => ({ name: HUB_LABELS[k], color: HUB_COLORS[k], data: hubData.daily.map(d => [d.timestamp, d[k] || 0]) }));
    if (hubCharts.activity) {
      hubCharts.activity.updateOptions({ series, colors: series.map(s => s.color) }, false, true);
      return;
    }
    hubCharts.activity = new ApexCharts(el, {
      series,
      chart: { type: 'bar', stacked: true, height: 330, background: 'transparent', toolbar: { show: false }, zoom: { enabled: false }, animations: { enabled: true, easing: 'easeinout', speed: 350 } },
      colors: series.map(s => s.color),
      plotOptions: { bar: { columnWidth: '62%', borderRadius: 3, borderRadiusApplication: 'end', borderRadiusWhenStacked: 'last' } },
      stroke: { show: true, width: 1, colors: ['#FFFDF8'] },
      dataLabels: { enabled: false },
      xaxis: { type: 'datetime', labels: { style: HUB_AXIS_STYLE, datetimeUTC: false, format: 'dd MMM' }, axisBorder: { color: '#E2D6B8' }, axisTicks: { color: '#E2D6B8' } },
      yaxis: { min: 0, forceNiceScale: true, labels: { style: HUB_AXIS_STYLE, formatter: (v) => Math.round(v) } },
      grid: { borderColor: '#E8DFC8', strokeDashArray: 4, padding: { left: 15, right: 25, top: 10, bottom: 10 } },
      theme: { mode: 'light' },
      legend: { show: true, position: 'bottom', horizontalAlign: 'center', fontSize: '12px', labels: { colors: '#2C2C2C' }, markers: { radius: 12, width: 10, height: 10 }, itemMargin: { horizontal: 14, vertical: 8 } },
      tooltip: { theme: 'light', shared: true, intersect: false, x: { format: 'dd MMM yyyy' } }
    });
    hubCharts.activity.render();
  }

  function renderHubFunnelChart() {
    const el = document.getElementById('hubFunnelChart');
    if (!el || !hubData) return;
    const t = hubData.totals;
    setElementText('hubFulfilRate', `${t.fulfilRatePct}%`);
    setElementText('hubMedianWait', t.medianFulfilMs == null ? '—' : formatDuration(t.medianFulfilMs));
    setElementText('hubPeopleWaiting', formatNumber(t.peopleWaiting));
    const series = [t.openRequests, t.claimedRequests, t.fulfilledRequests];
    if (hubCharts.funnel) {
      hubCharts.funnel.updateSeries(series);
      return;
    }
    hubCharts.funnel = new ApexCharts(el, {
      series,
      labels: ['Open', 'Claimed', 'Fulfilled'],
      colors: [HUB_COLORS.open, HUB_COLORS.claimed, HUB_COLORS.fulfilled],
      chart: { type: 'donut', height: 250, fontFamily: 'Inter, sans-serif' },
      stroke: { colors: ['#FFFDF8'], width: 3 },
      dataLabels: { enabled: true, style: { fontSize: '11px', fontWeight: 700 }, dropShadow: { enabled: false } },
      plotOptions: { pie: { donut: { size: '62%', labels: { show: true, total: { show: true, label: 'Requests', color: '#78716C', fontWeight: 700 }, value: { color: '#2C2C2C', fontWeight: 800 } } } } },
      legend: { position: 'right', fontSize: '12px', labels: { colors: '#2C2C2C' }, markers: { radius: 12, width: 10, height: 10 } },
      tooltip: { theme: 'light' },
      noData: { text: 'No requests yet', style: { color: '#78716C' } }
    });
    hubCharts.funnel.render();
  }

  function renderHubSubjectsChart() {
    const el = document.getElementById('hubSubjectsChart');
    if (!el || !hubData) return;
    const rows = hubData.subjects.slice(0, 8);
    const series = [
      { name: 'Labs Shared', data: rows.map(r => r.packs) },
      { name: 'Open Requests', data: rows.map(r => r.openRequests) }
    ];
    const categories = rows.map(r => r.subject);
    if (hubCharts.subjects) {
      hubCharts.subjects.updateOptions({ series, xaxis: { categories } }, false, true);
      return;
    }
    hubCharts.subjects = new ApexCharts(el, {
      series,
      chart: { type: 'bar', height: 300, stacked: true, toolbar: { show: false }, fontFamily: 'Inter, sans-serif' },
      colors: [HUB_COLORS.packs, HUB_COLORS.requests],
      plotOptions: { bar: { horizontal: true, barHeight: '62%', borderRadius: 4 } },
      dataLabels: { enabled: false },
      xaxis: { categories, labels: { style: HUB_AXIS_STYLE, formatter: (v) => Math.round(v) }, axisBorder: { color: '#E2D6B8' } },
      yaxis: { labels: { style: { ...HUB_AXIS_STYLE, colors: '#2C2C2C' }, maxWidth: 140 } },
      grid: { borderColor: '#E8DFC8', strokeDashArray: 4 },
      legend: { position: 'bottom', fontSize: '12px', labels: { colors: '#2C2C2C' }, markers: { radius: 12, width: 10, height: 10 } },
      tooltip: { theme: 'light', shared: true, intersect: false },
      noData: { text: 'No subjects yet', style: { color: '#78716C' } }
    });
    hubCharts.subjects.render();
  }

  function renderHubClassesTable(filter = '') {
    const tbody = document.getElementById('hubClassesBody');
    const empty = document.getElementById('hubClassesEmpty');
    if (!tbody || !hubData) return;
    const q = String(filter || '').trim().toLowerCase();
    const list = hubData.classes.filter(c => !q || c.name.toLowerCase().includes(q) || c.spaceCode.toLowerCase().includes(q));
    if (empty) empty.style.display = list.length ? 'none' : 'block';
    tbody.innerHTML = list.map(c => {
      const priv = c.visibility !== 'public';
      const access = priv
        ? `<span class="hub-access-pill hub-access-pill--private">${c.visibility === 'unlisted' ? 'Unlisted' : 'Private'}${c.hasPin ? ' · PIN' : ''}</span>`
        : '<span class="hub-access-pill hub-access-pill--open">Open</span>';
      return `
        <tr>
          <td><span class="tag-code" data-hub-copy="${escapeHtml(c.spaceCode)}" title="Copy invite link">${escapeHtml(c.spaceCode)}</span></td>
          <td style="font-weight:600;max-width:220px;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(c.name)}</td>
          <td>${access}</td>
          <td>${c.creator ? `<span class="account-pill" title="${escapeHtml(c.creator)}">${escapeHtml(c.creator)}</span>` : '<span class="hub-muted">—</span>'}</td>
          <td>${formatNumber(c.members)}</td>
          <td>${formatNumber(c.packs)}</td>
          <td>${formatNumber(c.openRequests)}</td>
          <td>${formatNumber(c.downloads)}</td>
          <td class="hub-muted">${formatAgo(c.lastActivityAt)}</td>
        </tr>`;
    }).join('');
    tbody.querySelectorAll('[data-hub-copy]').forEach(el => {
      el.addEventListener('click', () => {
        const link = `${window.location.origin}/space/${el.dataset.hubCopy}`;
        navigator.clipboard.writeText(link).then(() => showToast(`Copied: ${link}`));
      });
    });
  }

  function renderHubRecentTable() {
    const tbody = document.getElementById('hubRecentBody');
    const empty = document.getElementById('hubRecentEmpty');
    if (!tbody || !hubData) return;
    const list = hubData.recent || [];
    if (empty) empty.style.display = list.length ? 'none' : 'block';
    const typeLabel = { pack: 'Shared', fulfilled: 'Answered', request: 'Request' };
    tbody.innerHTML = list.map(r => {
      const details = r.type === 'request'
        ? `${r.status === 'FULFILLED' ? 'Fulfilled' : r.status === 'CLAIMED' ? 'Claimed' : 'Open'} · ${r.waiting} waiting`
        : `${r.files} file(s) · ${formatBytes(r.size)} · ${r.downloads} dl${r.health !== 'ok' ? ' · warning' : ''}`;
      return `
        <tr>
          <td><span class="hub-type-pill hub-type-pill--${r.type}">${typeLabel[r.type] || r.type}</span></td>
          <td style="font-weight:600;max-width:260px;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(r.title)}</td>
          <td>${escapeHtml(r.subject || 'Other')}</td>
          <td class="${r.isClass ? 'hub-where-class' : ''}">${escapeHtml(r.where)}</td>
          <td class="hub-muted">${details}</td>
          <td class="hub-muted">${formatAgo(r.createdAt)}</td>
        </tr>`;
    }).join('');
  }

  function formatDuration(ms) {
    const mins = Math.round(ms / 60000);
    if (mins < 60) return `${Math.max(1, mins)}m`;
    const hrs = mins / 60;
    if (hrs < 48) return `${hrs.toFixed(hrs < 10 ? 1 : 0)}h`;
    return `${Math.round(hrs / 24)}d`;
  }

  function formatAgo(ts) {
    if (!ts) return '—';
    const diff = Date.now() - ts;
    if (diff < 60000) return 'just now';
    return `${formatDuration(diff)} ago`;
  }

})();
