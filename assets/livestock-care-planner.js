(() => {
  const root = document.getElementById('livestock-care-planner');
  if (!root) return;
  const storageKey = 'boatswain:farm:livestock-care-draft:v1';
  const money = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 2 });
  const number = (selector) => {
    const value = Number(root.querySelector(selector)?.value ?? 0);
    return Number.isFinite(value) && value >= 0 ? value : 0;
  };
  const setMoney = (selector, value) => {
    const node = root.querySelector(selector);
    if (node) node.textContent = money.format(value);
  };
  const fields = () => ({
    months: number('#careMonths'),
    days: number('#careDays'),
    labour: number('#careLabour'),
    maintenance: number('#careMaintenance'),
    animals: [...root.querySelectorAll('[data-care-animal]')].map((row) => ({
      type: row.dataset.careAnimal,
      quantity: Number(row.querySelector('[data-care="quantity"]').value),
      feed: Number(row.querySelector('[data-care="feed"]').value),
      vet: Number(row.querySelector('[data-care="vet"]').value),
      service: Number(row.querySelector('[data-care="service"]').value)
    }))
  });
  const calculate = () => {
    const data = fields();
    const validPeriod = data.months >= 1 && data.months <= 24 && data.days >= 1 && data.days <= 31;
    let livestockTotal = 0;
    for (const animal of data.animals) {
      const row = root.querySelector('[data-care-animal="' + animal.type + '"]');
      const valid = [animal.quantity, animal.feed, animal.vet, animal.service].every((v) => Number.isFinite(v) && v >= 0);
      const subtotal = valid && validPeriod
        ? animal.quantity * animal.feed * data.days * data.months
          + animal.vet * data.months
          + animal.quantity * animal.service * data.months
        : 0;
      livestockTotal += subtotal;
      row.querySelector('[data-care-subtotal]').textContent = money.format(subtotal);
    }
    const operationsTotal = validPeriod ? (data.labour + data.maintenance) * data.months : 0;
    const grandTotal = livestockTotal + operationsTotal;
    setMoney('#careLivestockTotal', livestockTotal);
    setMoney('#careOperationsTotal', operationsTotal);
    setMoney('#careGrandTotal', grandTotal);
    const breakdown = root.querySelector('#careBreakdown');
    breakdown.textContent = validPeriod
      ? 'Period: ' + data.months + ' month(s) × ' + data.days + ' days. Feed, veterinary, service, labour and maintenance are shown as separate planning inputs. Total is an estimate, not an approved expense.'
      : 'Enter a planning period of 1–24 months and 1–31 days per month. Negative or invalid values are not included.';
    return { ...data, livestockTotal, operationsTotal, grandTotal, validPeriod };
  };
  const apply = (data) => {
    if (!data || typeof data !== 'object') return;
    for (const [key, selector] of [['months','#careMonths'],['days','#careDays'],['labour','#careLabour'],['maintenance','#careMaintenance']]) {
      if (Number.isFinite(Number(data[key])) && Number(data[key]) >= 0) root.querySelector(selector).value = String(data[key]);
    }
    if (Array.isArray(data.animals)) {
      for (const animal of data.animals) {
        const row = root.querySelector('[data-care-animal="' + animal.type + '"]');
        if (!row) continue;
        for (const key of ['quantity','feed','vet','service']) {
          if (Number.isFinite(Number(animal[key])) && Number(animal[key]) >= 0) row.querySelector('[data-care="' + key + '"]').value = String(animal[key]);
        }
      }
    }
    calculate();
  };
  root.addEventListener('input', (event) => {
    if (event.target.matches('input')) calculate();
  });
  root.querySelector('#careSave').addEventListener('click', () => {
    const data = calculate();
    if (!data.validPeriod) {
      root.querySelector('#careSaveStatus').textContent = 'Correct the planning period before saving.';
      return;
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(data));
      root.querySelector('#careSaveStatus').textContent = 'Planning draft saved on this device at ' + new Date().toLocaleString() + '.';
    } catch {
      root.querySelector('#careSaveStatus').textContent = 'This browser could not save the draft. You can still print or save this worksheet as PDF.';
    }
  });
  root.querySelector('#carePrint').addEventListener('click', () => {
    calculate();
    window.print();
  });
  root.querySelector('#careReset').addEventListener('click', () => {
    root.querySelector('#careMonths').value = '4';
    root.querySelector('#careDays').value = '30';
    root.querySelector('#careLabour').value = '0';
    root.querySelector('#careMaintenance').value = '0';
    const defaults = { cattle:4, chickens:20, horses:3, fish:100 };
    for (const row of root.querySelectorAll('[data-care-animal]')) {
      row.querySelector('[data-care="quantity"]').value = String(defaults[row.dataset.careAnimal] ?? 0);
      for (const key of ['feed','vet','service']) row.querySelector('[data-care="' + key + '"]').value = '0';
    }
    try { localStorage.removeItem(storageKey); } catch {}
    root.querySelector('#careSaveStatus').textContent = 'Worksheet reset. No saved draft remains in this browser.';
    calculate();
  });
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      apply(JSON.parse(saved));
      root.querySelector('#careSaveStatus').textContent = 'A previously saved local draft was restored on this device.';
    } else calculate();
  } catch {
    calculate();
    root.querySelector('#careSaveStatus').textContent = 'Local draft storage is unavailable in this browser. The worksheet still calculates and can be printed.';
  }
})();
