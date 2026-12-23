(() => {
  const localHost = ['localhost', '127.0.0.1'].includes(location.hostname);
  const API = localHost ? 'http://localhost:5000' : (location.protocol === 'file:' ? '' : (document.querySelector('meta[name="boatswain-api-url"]')?.content || '').trim());
  const cloudEnabled = !localHost && !!API;
  const tokenKey = 'boatswain-local-portal-token';
  const roleKey = 'boatswain-local-portal-role';
  let token = localHost ? (sessionStorage.getItem(tokenKey) || '') : '';
  let role = localHost ? (sessionStorage.getItem(roleKey) || '') : '';
  let supabasePromise = null;
  if (cloudEnabled) {
    const supabaseUrl = document.querySelector('meta[name="supabase-url"]')?.content || '';
    const publishableKey = document.querySelector('meta[name="supabase-publishable-key"]')?.content || '';
    supabasePromise = import('https://esm.sh/@supabase/supabase-js@2.49.1').then(({ createClient }) =>
      createClient(supabaseUrl, publishableKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
    );
  }
  let courses = [];
  let lessonDrafts = [];
  const $ = (id) => document.getElementById(id);
  const status = (message, kind = '') => { $('apiStatus').textContent = message; $('apiStatus').className = 'status ' + kind; const retry = $('retryAcademyConnection'); if (retry) retry.classList.toggle('hidden', kind !== 'error'); };
  async function api(path, options = {}) {
    if (!API) throw new Error('The Academy API is not deployed on this website yet. Run the full local application with npm run dev, or configure the approved cloud API before public launch.');
    let response;
    try {
      response = await fetch(API + path, {
        ...options,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(options.headers || {}) }
      });
    } catch (error) {
      const detail = error instanceof TypeError && /fetch/i.test(error.message)
        ? 'The Academy service could not be reached. Check the Supabase Edge Function deployment, the website CORS allowlist and your connection. No enrolment or course progress was changed.'
        : (error.message || 'The Academy service could not be reached.');
      throw new Error(detail);
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'The learning service could not complete this request.');
    return data;
  }
  function node(tag, text, className) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  }
  function syncAuth() {
    $('loginForm').classList.toggle('hidden', !!token);
    $('signedIn').classList.toggle('hidden', !token);
    $('myLearning').classList.toggle('hidden', !token);
    $('adminPanel').classList.toggle('hidden', !token || role !== 'ADMIN');
    $('courseLibraryPanel').classList.toggle('hidden', !token || role !== 'ADMIN');
    $('authTitle').textContent = token ? 'Account connected' : 'Sign in to continue';
  }
  function renderCatalog() {
    const root = $('courseCatalog'); root.replaceChildren();
    if (!courses.length) { root.append(node('p', 'No published courses are available yet.', 'muted')); return; }
    for (const course of courses) {
      const card = node('article', undefined, 'course');
      card.append(node('span', course.durationMonths + '-month programme', 'tag'));
      card.append(node('h3', course.title));
      card.append(node('p', course.description));
      card.append(node('p', course.lessons.length + ' lessons · ' + course.credentialLabel));
      card.append(node('p', course.accreditationNote, 'muted'));
      const outline = node('details');
      outline.append(node('summary', 'View course outline'));
      const list = node('ol');
      for (const lesson of course.lessons) {
        const item = node('li', lesson.title);
        if (lesson.summary) item.append(node('small', ' — ' + lesson.summary));
        list.append(item);
      }
      outline.append(list); card.append(outline);
      const button = node('button', token ? 'Enrol in this course' : 'Sign in to enrol');
      button.type = 'button';
      button.addEventListener('click', async () => {
        if (!token) { $('loginForm').scrollIntoView({ behavior: 'smooth', block: 'center' }); status('Sign in with your Boatswain customer account to enrol.'); return; }
        button.disabled = true;
        try { await api('/api/me/academy/enrollments', { method: 'POST', body: JSON.stringify({ courseId: course.id }) }); await loadEnrollments(); status('Course enrolment is active.', 'success'); }
        catch (error) { status(error.message, 'error'); }
        finally { button.disabled = false; }
      });
      card.append(button); root.append(card);
    }
  }
  async function loadAdminCourses() {
    if (role !== 'ADMIN' || !token) return;
    const root = $('adminCourseList');
    root.replaceChildren(node('p', 'Loading course administration…', 'muted'));
    try {
      const data = await api('/api/staff/academy/courses');
      const items = data.courses || [];
      root.replaceChildren();
      if (!items.length) { root.append(node('p', 'No courses have been created yet.', 'muted')); return; }
      const table = node('table');
      const head = node('thead'), heading = node('tr');
      for (const label of ['Course', 'Duration', 'Lessons / learners', 'Status', 'Action']) heading.append(node('th', label));
      head.append(heading); table.append(head);
      const body = node('tbody');
      for (const course of items) {
        const row = node('tr');
        row.append(node('td', course.title + ' · ' + course.slug));
        row.append(node('td', course.durationMonths + ' months'));
        row.append(node('td', (course._count?.lessons ?? 0) + ' lessons · ' + (course._count?.enrollments ?? 0) + ' learners'));
        row.append(node('td', course.status));
        const actionCell = node('td');
        if (course.status !== 'PUBLISHED') {
          const publish = node('button', 'Publish'); publish.type = 'button';
          publish.addEventListener('click', async () => {
            publish.disabled = true;
            try {
              await api('/api/staff/academy/courses/' + encodeURIComponent(course.id) + '/status', { method: 'PATCH', body: JSON.stringify({ status: 'PUBLISHED' }) });
              await Promise.all([loadAdminCourses(), loadCatalog()]);
              status('Course published and available in the learner catalogue.', 'success');
            } catch (error) { publish.disabled = false; status(error.message, 'error'); }
          });
          actionCell.append(publish);
        } else {
          const archive = node('button', 'Archive', 'secondary'); archive.type = 'button';
          archive.addEventListener('click', async () => {
            if (!window.confirm('Archive this course? Existing enrolments and progress will be retained, but new learners will not be able to enrol.')) return;
            archive.disabled = true;
            try {
              await api('/api/staff/academy/courses/' + encodeURIComponent(course.id) + '/status', { method: 'PATCH', body: JSON.stringify({ status: 'ARCHIVED' }) });
              await Promise.all([loadAdminCourses(), loadCatalog()]);
              status('Course archived. Existing learner records were retained.', 'success');
            } catch (error) { archive.disabled = false; status(error.message, 'error'); }
          });
          actionCell.append(archive);
        }
        row.append(actionCell); body.append(row);
      }
      table.append(body);
      const wrap = node('div', undefined, 'table-wrap'); wrap.append(table); root.append(wrap);
    } catch (error) {
      root.replaceChildren(node('p', error.message, 'muted'));
      status(error.message, 'error');
    }
  }
  async function loadCatalog() {
    const data = await api('/api/academy/courses');
    courses = data.courses || [];
    renderCatalog();
  }
  async function loadEnrollments() {
    if (!token) return;
    const data = await api('/api/me/academy/enrollments');
    const root = $('enrollments'); root.replaceChildren();
    if (!data.enrollments?.length) { root.append(node('p', 'You have not enrolled in a course yet.', 'muted')); return; }
    for (const enrollment of data.enrollments) {
      const card = node('article', undefined, 'course-detail');
      card.append(node('h3', enrollment.course.title));
      card.append(node('span', enrollment.progressPercent + '% complete · ' + enrollment.completedLessons + '/' + enrollment.totalLessons + ' lessons', 'tag'));
      for (const lesson of enrollment.course.lessons) {
        const completed = enrollment.progress.some(item => item.lessonId === lesson.id);
        const section = node('section', undefined, 'lesson');
        section.append(node('h4', lesson.sequence + '. ' + lesson.title + (completed ? ' ✓' : '')));
        if (lesson.summary) section.append(node('p', lesson.summary));
        section.append(node('p', lesson.content));
        if (lesson.resourceUrl) {
          const link = node('a', 'Open learning resource'); link.href = lesson.resourceUrl; link.target = '_blank'; link.rel = 'noopener noreferrer'; section.append(link);
        }
        const done = node('button', completed ? 'Lesson completed' : 'Mark lesson complete', completed ? 'secondary' : '');
        done.type = 'button'; done.disabled = completed || enrollment.status === 'COMPLETED';
        done.addEventListener('click', async () => {
          done.disabled = true;
          try {
            await api('/api/me/academy/enrollments/' + encodeURIComponent(enrollment.id) + '/lessons/' + encodeURIComponent(lesson.id) + '/complete', { method: 'POST', body: '{}' });
            await loadEnrollments(); status('Lesson progress saved to your account.', 'success');
          } catch (error) { done.disabled = false; status(error.message, 'error'); }
        });
        section.append(done); card.append(section);
      }
      root.append(card);
    }
  }
  $('loginForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('loginForm').querySelector('button'); button.disabled = true;
    const form = new FormData(event.currentTarget);
    try {
      let customer;
      if (localHost) {
        const data = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: form.get('email'), password: form.get('password') }) });
        token = data.accessToken; customer = data.customer;
        sessionStorage.setItem(tokenKey, token);
      } else if (cloudEnabled) {
        const client = await supabasePromise;
        const { data, error } = await client.auth.signInWithPassword({ email: String(form.get('email')), password: String(form.get('password')) });
        if (error) throw error;
        token = data.session?.access_token || '';
        if (!token) throw new Error('Supabase did not return a signed-in session.');
        customer = (await api('/api/me')).customer;
      } else throw new Error('The Academy account service is not configured.');
      role = customer?.role || '';
      if (localHost) sessionStorage.setItem(roleKey, role);
      $('welcome').textContent = 'Signed in as ' + (customer?.fullName || customer?.email || 'Boatswain learner') + ' · ' + role;
      syncAuth(); await loadEnrollments(); renderCatalog(); if (role === 'ADMIN') await loadAdminCourses(); status('Your private learning account is connected.', 'success');
    } catch (error) { status(error.message, 'error'); }
    finally { button.disabled = false; }
  });
  $('logout').addEventListener('click', async () => {
    try {
      if (cloudEnabled) { const client = await supabasePromise; await client.auth.signOut(); }
      else if (token) await api('/api/auth/logout', { method: 'POST', body: '{}' });
    } catch {}
    token = ''; role = '';
    if (localHost) { sessionStorage.removeItem(tokenKey); sessionStorage.removeItem(roleKey); }
    $('welcome').textContent = ''; syncAuth(); renderCatalog(); $('enrollments').replaceChildren(); status('You have signed out.'); 
  });
  $('refreshAdminCourses')?.addEventListener('click', () => loadAdminCourses());
  $('addLesson').addEventListener('click', () => {
    const title = $('lessonTitle').value.trim(), content = $('lessonContent').value.trim();
    if (title.length < 3 || content.length < 20) { status('Add a lesson title and at least 20 characters of lesson material.', 'error'); return; }
    lessonDrafts.push({ title, summary: $('lessonSummary').value.trim(), content, sequence: lessonDrafts.length + 1 });
    $('lessonTitle').value = ''; $('lessonSummary').value = ''; $('lessonContent').value = '';
    $('lessonCount').textContent = lessonDrafts.length + ' lessons added';
    $('lessonDrafts').replaceChildren(...lessonDrafts.map(item => node('li', item.sequence + '. ' + item.title)));
    status('Lesson added to the course draft.');
  });
  $('retryAcademyConnection')?.addEventListener('click', async () => {\n    const button = $('retryAcademyConnection');\n    button.disabled = true;\n    status('Reconnecting to the learning service…');\n    try {\n      await loadCatalog();\n      if (token) await loadEnrollments();\n      if (role === 'ADMIN' && token) await loadAdminCourses();\n      status('Learning catalogue connected.', 'success');\n    } catch (error) { status(error.message, 'error'); }\n    finally { button.disabled = false; }\n  });\n  $('courseForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (lessonDrafts.length === 0) { status('Add at least one lesson before creating a course.', 'error'); return; }
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const title = String(form.get('title')).trim();
    const slug = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString(36);
    const payload = { slug, title, description: form.get('description'), durationMonths: Number(form.get('durationMonths')), lessons: lessonDrafts };
    try {
      const created = await api('/api/staff/academy/courses', { method: 'POST', body: JSON.stringify(payload) });
      await api('/api/staff/academy/courses/' + encodeURIComponent(created.course.id) + '/status', { method: 'PATCH', body: JSON.stringify({ status: 'PUBLISHED' }) });
      lessonDrafts = []; formElement.reset(); $('lessonCount').textContent = '0 lessons added'; $('lessonDrafts').replaceChildren();
      await Promise.all([loadCatalog(), loadAdminCourses()]); status('Course created and published to the catalogue.', 'success');
    } catch (error) { status(error.message, 'error'); }
  });
  syncAuth();
  (async () => {
    try {
      if (cloudEnabled) {
        const client = await supabasePromise;
        const { data } = await client.auth.getSession();
        if (data.session?.access_token) {
          token = data.session.access_token;
          const profile = await api('/api/me');
          role = profile.customer?.role || '';
          $('welcome').textContent = 'Signed in as ' + (profile.customer?.fullName || profile.customer?.email || 'Boatswain learner') + ' · ' + role;
          syncAuth();
        }
      } else if (localHost && token) {
        const profile = await api('/api/me');
        role = profile.customer?.role || role;
        $('welcome').textContent = 'Signed in as ' + (profile.customer?.fullName || profile.customer?.email || 'Boatswain learner') + ' · ' + role;
        syncAuth();
      }
      await loadCatalog();
      if (token) { await loadEnrollments(); if (role === 'ADMIN') await loadAdminCourses(); }
      status('Learning catalogue connected.', 'success');
    } catch (error) { status(error.message, 'error'); }
  })();
})();
