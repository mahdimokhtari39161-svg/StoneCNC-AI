(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const panel = $('camWorkspace');
  if (!panel) return;

  const CONTROLLERS = {
    unknown: { title: 'کنترلر نامشخص', post: 'none', tested: false, note: 'تا زمان شناسایی کنترلر و مدل دقیق ماشین، تولید G-code غیرفعال است.' },
    mach3: { title: 'Mach3', post: 'template-only', tested: false, note: 'صرفاً پروفایل انتخابی است؛ پست‌پروسسور و تنظیمات اختصاصی ماشین هنوز اعتبارسنجی نشده‌اند.' },
    ncstudio: { title: 'NcStudio', post: 'template-only', tested: false, note: 'نسخه کنترلر و سازنده ماشین باید مشخص شود؛ این انتخاب به معنی پشتیبانی تأییدشده نیست.' },
    syntec: { title: 'Syntec', post: 'template-only', tested: false, note: 'مدل کنترلر، پیکربندی محورها و قالب کد دستگاه باید جداگانه تأیید شود.' },
    siemens: { title: 'Siemens', post: 'template-only', tested: false, note: 'نسخه کنترلر و پیکربندی سازنده ماشین برای پست‌پروسسور لازم است.' },
    fanuc: { title: 'Fanuc', post: 'template-only', tested: false, note: 'سازگاری کد به مدل کنترلر، سازنده ماشین و گزینه‌های نصب‌شده وابسته است.' },
    other: { title: 'سایر / اختصاصی', post: 'none', tested: false, note: 'نام، نسخه و مستندات کنترلر باید ثبت و برای آن پروفایل مستقل تعریف شود.' }
  };

  const MACHINE_TYPES = {
    mill3: 'فرز سنگ سه‌محور',
    rotary4: 'فرز سنگ چهارمحور',
    gantry5: 'فرز سنگ پنج‌محور',
    bridge: 'اره پل / برش اسلب',
    waterjet: 'واترجت',
    wire: 'قله‌بر / سیم برش',
    other: 'سایر ماشین‌ها'
  };

  const CHECKS = [
    ['camMachineVerified', 'مشخصات ماشین با پلاک و دفترچه سازنده تطبیق داده شده است.'],
    ['camWorkholdingVerified', 'روش مهار سنگ، گیره‌ها و محدوده حرکت بررسی شده است.'],
    ['camToolVerified', 'نوع ابزار و سازگاری آن با جنس سنگ و عملیات تأیید شده است.'],
    ['camSimulationVerified', 'مسیر ابزار در نرم‌افزار CAM شبیه‌سازی و بازبینی شده است.']
  ];

  const getNum = (id) => {
    const value = Number($(id)?.value);
    return Number.isFinite(value) ? value : NaN;
  };

  const profile = () => CONTROLLERS[$('camController').value] || CONTROLLERS.unknown;

  function controllerNote() {
    const selected = profile();
    $('camControllerNote').textContent = selected.note;
    $('camControllerBadge').textContent = selected.tested ? 'تأییدشده' : 'تأییدنشده';
    $('camControllerBadge').dataset.state = selected.tested ? 'ok' : 'warn';
  }

  function collectConfig() {
    return {
      schema: 'stonecnc.cam-setup.v1',
      application: 'StoneCNC AI',
      createdAt: new Date().toISOString(),
      machine: {
        type: $('camMachineType').value,
        typeLabel: MACHINE_TYPES[$('camMachineType').value] || 'نامشخص',
        controller: $('camController').value,
        controllerLabel: profile().title,
        model: $('camMachineModel').value.trim(),
        axes: Number($('camAxes').value),
        workCoordinateSystem: $('camWcs').value,
        units: 'mm'
      },
      workpiece: {
        width_mm: getNum('width'),
        height_mm: getNum('height'),
        thickness_mm: getNum('thickness'),
        material: $('material')?.value || 'نامشخص',
        operation: $('operation')?.value || 'نامشخص'
      },
      tool: {
        type: $('camToolType').value,
        diameter_mm: getNum('tool'),
        cuttingFeed_mm_min: getNum('camFeed'),
        plungeFeed_mm_min: getNum('camPlunge'),
        spindleRpm: getNum('camRpm')
      },
      verification: Object.fromEntries(CHECKS.map(([id]) => [id, $(id).checked])),
      postProcessor: {
        status: 'disabled-until-machine-validation',
        generated: false,
        note: 'هیچ G-code یا مسیر ابزار قابل اجرای دستگاه در این فایل وجود ندارد.'
      }
    };
  }

  function buildReport() {
    const config = collectConfig();
    const issues = [];
    const warnings = [];
    const info = [];

    if ($('design')?.children.length) info.push('هندسه دوبعدی در میز طراحی وجود دارد.');
    else warnings.push('هنوز هندسه‌ای روی میز طراحی قرار نگرفته است.');

    if (!(config.workpiece.width_mm > 0) || !(config.workpiece.height_mm > 0) || !(config.workpiece.thickness_mm > 0)) {
      issues.push('ابعاد قطعه یا ضخامت سنگ معتبر نیست.');
    }

    if (!(config.tool.diameter_mm > 0)) issues.push('قطر ابزار باید بیشتر از صفر باشد.');
    if (!Number.isFinite(config.tool.cuttingFeed_mm_min) || config.tool.cuttingFeed_mm_min <= 0) warnings.push('پیشروی برش واقعی از دفترچه ابزار/ماشین وارد نشده است.');
    if (!Number.isFinite(config.tool.plungeFeed_mm_min) || config.tool.plungeFeed_mm_min <= 0) warnings.push('پیشروی ورود ابزار مشخص نشده است.');
    if (!Number.isFinite(config.tool.spindleRpm) || config.tool.spindleRpm <= 0) warnings.push('دور اسپیندل واقعی ثبت نشده است.');

    const depth = getNum('depth');
    if (!Number.isFinite(depth) || depth < 0) issues.push('عمق عملیات نامعتبر است.');
    else if (depth > config.workpiece.thickness_mm) issues.push('عمق عملیات از ضخامت قطعه بیشتر است؛ احتمال عبور از قطعه وجود دارد.');

    if (config.machine.controller === 'unknown' || config.machine.controller === 'other') {
      issues.push('کنترلر دقیق ماشین هنوز شناسایی نشده است.');
    } else {
      warnings.push('پروفایل این کنترلر فقط انتخاب اولیه است و پست‌پروسسور آن تأیید نشده است.');
    }

    if (!config.machine.model) warnings.push('مدل و سازنده ماشین ثبت نشده است.');
    if (!CHECKS.every(([id]) => $(id).checked)) warnings.push('همه کنترل‌های ایمنی و بازبینی هنوز تأیید نشده‌اند.');
    if (!profile().tested) warnings.push('هیچ پست‌پروسسور تأییدشده‌ای برای این پیکربندی فعال نیست.');

    const blocked = issues.length > 0 || !profile().tested || !CHECKS.every(([id]) => $(id).checked);
    const state = blocked ? 'blocked' : 'review';
    const title = blocked ? 'آماده تولید نیست' : 'نیازمند تأیید نهایی مهندسی';
    return { config, issues, warnings, info, state, title };
  }

  function renderReport() {
    const report = buildReport();
    $('camReportTitle').textContent = report.title;
    $('camReportTitle').dataset.state = report.state;
    $('camReportSummary').textContent = report.issues.length
      ? report.issues.length + ' مانع اصلی · ' + report.warnings.length + ' هشدار'
      : report.warnings.length + ' هشدار / مورد نیازمند بررسی';

    const list = $('camReportList');
    list.replaceChildren();
    const rows = [
      ...report.issues.map(text => ({ text: 'مانع: ' + text, state: 'bad' })),
      ...report.warnings.map(text => ({ text: 'بررسی: ' + text, state: 'warn' })),
      ...report.info.map(text => ({ text: 'اطلاعات: ' + text, state: 'ok' }))
    ];
    if (!rows.length) rows.push({ text: 'اطلاعات اولیه ثبت شد؛ اعتبارسنجی ماشین و CAM همچنان لازم است.', state: 'warn' });
    for (const row of rows) {
      const li = document.createElement('li');
      li.textContent = row.text;
      li.dataset.state = row.state;
      list.append(li);
    }
    $('camStatus').textContent = report.state === 'blocked'
      ? 'وضعیت: تولید مسیر ابزار مسدود است'
      : 'وضعیت: فقط برای بازبینی مهندسی';
    $('camReport').hidden = false;
    return report;
  }

  function download(filename, data, type) {
    const blob = new Blob([data], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function saveDraft() {
    const config = collectConfig();
    try {
      localStorage.setItem('stonecnc_cam_setup_v1', JSON.stringify(config));
    } catch (_) {
      $('camStatus').textContent = 'ذخیره محلی در این مرورگر در دسترس نیست.';
    }
  }

  function loadDraft() {
    try {
      const saved = JSON.parse(localStorage.getItem('stonecnc_cam_setup_v1') || 'null');
      if (!saved || saved.schema !== 'stonecnc.cam-setup.v1') return;
      const mapping = {
        camMachineType: saved.machine?.type,
        camMachineModel: saved.machine?.model,
        camAxes: saved.machine?.axes,
        camWcs: saved.machine?.workCoordinateSystem,
        camToolType: saved.tool?.type,
        camFeed: Number.isFinite(saved.tool?.cuttingFeed_mm_min) ? saved.tool.cuttingFeed_mm_min : '',
        camPlunge: Number.isFinite(saved.tool?.plungeFeed_mm_min) ? saved.tool.plungeFeed_mm_min : '',
        camRpm: Number.isFinite(saved.tool?.spindleRpm) ? saved.tool.spindleRpm : ''
      };
      for (const [id, value] of Object.entries(mapping)) if (value !== undefined && value !== null && $(id)) $(id).value = value;
      // The controller intentionally remains unknown until the user identifies it.
      for (const [id] of CHECKS) $(id).checked = Boolean(saved.verification?.[id]);
    } catch (_) { /* Ignore an unreadable local draft. */ }
  }

  $('camController').addEventListener('change', () => { controllerNote(); saveDraft(); });
  panel.querySelectorAll('input, select').forEach(input => input.addEventListener('change', saveDraft));
  $('camAnalyze').addEventListener('click', renderReport);
  $('camExportSetup').addEventListener('click', () => {
    const report = renderReport();
    const data = {
      ...report.config,
      readiness: {
        state: report.state,
        title: report.title,
        blockers: report.issues,
        warnings: report.warnings,
        information: report.info
      }
    };
    download('stonecnc-cam-setup.json', JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
  });
  $('camExportReport').addEventListener('click', () => {
    const report = renderReport();
    const lines = [
      'StoneCNC AI - Engineering / CAM Setup Report',
      'Generated: ' + new Date().toISOString(),
      'Status: ' + report.title,
      '',
      'Machine: ' + report.config.machine.typeLabel,
      'Controller: ' + report.config.machine.controllerLabel,
      'Machine model: ' + (report.config.machine.model || 'Not specified'),
      'Axes: ' + report.config.machine.axes,
      'Workpiece (mm): ' + report.config.workpiece.width_mm + ' x ' + report.config.workpiece.height_mm + ' x ' + report.config.workpiece.thickness_mm,
      'Material: ' + report.config.workpiece.material,
      'Operation: ' + report.config.workpiece.operation,
      'Tool diameter (mm): ' + report.config.tool.diameter_mm,
      '',
      'BLOCKERS', ...report.issues.map(x => '- ' + x),
      '',
      'WARNINGS', ...report.warnings.map(x => '- ' + x),
      '',
      'INFORMATION', ...report.info.map(x => '- ' + x),
      '',
      'No G-code or machine-ready toolpath is included in this report.'
    ];
    download('stonecnc-engineering-report.txt', lines.join('\n'), 'text/plain;charset=utf-8');
  });

  loadDraft();
  $('camController').value = 'unknown';
  controllerNote();
  window.StoneCncCam = Object.freeze({ collectConfig });
})();