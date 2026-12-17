import { useState } from 'react';
import { Download, Pencil, Plus, ScrollText, ShieldCheck } from 'lucide-react';
import { useAdmin } from '../main.jsx';
import * as api from '../live.js';
import { Card, Drawer, Empty, Field, PageHead, Pill, Tabs, Toggle, fmtDT } from '../ui.jsx';
import { ACCESS, CAN, ROLES, audit, download, getStaff, read, saveStaff, toCSV } from '../store.js';

const MODULES = [
  ['dashboard', 'Dashboard'],
  ['orders', 'Orders'],
  ['inventory', 'Inventory'],
  ['bookings', 'Bookings'],
  ['customers', 'Guests'],
  ['menu', 'Menu'],
  ['offers', 'Offers & content'],
  ['publish', 'Prepare drafts'],
  ['reports', 'Reports'],
  ['settings', 'Settings'],
  ['staff', 'Staff & access'],
];
const ACTIONS = [
  ['publish', 'Publish and roll back'],
  ['refund', 'Issue refunds'],
  ['pause', 'Pause online ordering'],
  ['points', 'Adjust Crown Points, export guests'],
  ['block', 'Put accounts on hold'],
  ['purge', 'Reset demo data'],
];

export function Staff() {
  const a = useAdmin();
  const [tab, setTab] = useState('team');
  return (
    <>
      <PageHead
        eyebrow="Business"
        title="Staff & access"
        sub="Who can do what, and a record of every change made in the console."
      />
      <Tabs
        tabs={[
          ['team', 'Team', getStaff().length],
          ['roles', 'Roles and permissions'],
          ['audit', 'Audit trail', read('audit', []).length],
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'team' && <Team />}
      {tab === 'roles' && <Roles />}
      {tab === 'audit' && <Audit q={a.q} />}
    </>
  );
}

function Team() {
  const a = useAdmin();
  const { staff: me } = a;
  const [own, setList] = useState(getStaff);
  // live: the team comes from the API through the console's working copy
  const list = a.isLive ? getStaff() : own;
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  const [enrol, setEnrol] = useState(null);
  const owners = list.filter((s) => s.role === 'owner' && s.active).length;
  const commit = (next, action, target) => {
    saveStaff(next);
    setList(next);
    audit(me, action, target);
    a.refresh();
  };
  const submit = () => {
    const s = { ...edit, name: edit.name.trim() };
    if (!s.name) return setErr('Add a name.');
    if (a.isLive) {
      if (!s.id && !/^\d{4}$/.test(s.pin || '')) return setErr('PIN must be 4 digits.');
      if (s.pin && !/^\d{4}$/.test(s.pin)) return setErr('PIN must be 4 digits.');
      return api
        .saveStaffMember({ ...s, isNew: !s.id })
        .then((totp) => {
          a.refresh();
          a.toast(s.id ? 'Profile saved' : 'Profile added');
          setEdit(null);
          if (totp) setEnrol({ name: s.name, ...totp });
        })
        .catch((e) => setErr(e.message));
    }
    if (!/^\d{4}$/.test(s.pin)) return setErr('PIN must be 4 digits.');
    if (list.some((x) => x.pin === s.pin && x.id !== s.id)) return setErr('Another profile uses that PIN.');
    const orig = list.find((x) => x.id === s.id);
    if (orig && orig.role === 'owner' && (s.role !== 'owner' || !s.active) && owners < 2)
      return setErr('Keep at least one active owner.');
    if (s.id === me.id && !s.active) return setErr('You cannot deactivate yourself.');
    if (orig)
      commit(
        list.map((x) => (x.id === s.id ? s : x)),
        'Edited staff profile',
        s.name,
      );
    else commit([...list, { ...s, id: 's' + Date.now().toString(36) }], 'Added staff profile', s.name);
    setEdit(null);
  };
  return (
    <Card
      title="Team"
      sub="Each person signs in with their own profile, so the audit trail shows who did what."
      actions={
        <button
          className="a-btn gold sm"
          onClick={() => {
            setErr('');
            setEdit({ name: '', role: 'cashier', pin: '', active: true, twofa: false });
          }}
        >
          <Plus size={14} /> Add person
        </button>
      }
    >
      <ul className="a-list">
        {list.map((s) => (
          <li key={s.id} style={{ opacity: s.active ? 1 : 0.55 }}>
            <span className="a-av">
              {s.name
                .split(' ')
                .map((x) => x[0])
                .slice(0, 2)
                .join('')}
            </span>
            <div className="a-grow">
              <b>
                {s.name} {s.id === me.id && <Pill tone="gold">You</Pill>}
              </b>
              <small>
                {ROLES[s.role].label} · {ROLES[s.role].note}
              </small>
            </div>
            {s.twofa && (
              <Pill tone="ok">
                <ShieldCheck size={12} /> 2-step
              </Pill>
            )}
            {!s.active && <Pill>Inactive</Pill>}
            <button
              className="a-icon"
              onClick={() => {
                setErr('');
                setEdit({ ...s, pin: a.isLive ? '' : s.pin });
              }}
              aria-label={`Edit ${s.name}`}
            >
              <Pencil size={15} />
            </button>
          </li>
        ))}
      </ul>
      {enrol && (
        <Drawer title="Set up two-step sign-in" sub={enrol.name} onClose={() => setEnrol(null)}>
          <p style={{ marginBottom: 12 }}>
            Add this profile to an authenticator app (Google Authenticator, Microsoft Authenticator or similar) on the
            person’s own phone. This key is shown once.
          </p>
          <div className="a-field">
            <span className="a-lbl">Setup key</span>
            <code style={{ fontSize: 16, letterSpacing: '.12em', wordBreak: 'break-all' }}>{enrol.secret}</code>
          </div>
          <p style={{ marginTop: 14 }}>
            <a className="a-btn sm" href={enrol.uri}>
              Open in authenticator app
            </a>
          </p>
        </Drawer>
      )}
      {edit && (
        <Drawer
          title={edit.id ? edit.name : 'Add a person'}
          onClose={() => setEdit(null)}
          foot={
            <>
              {err && (
                <span className="a-err a-grow" role="alert" style={{ margin: 0 }}>
                  {err}
                </span>
              )}
              <button className="a-btn gold" onClick={submit}>
                Save
              </button>
            </>
          }
        >
          <div className="a-form">
            <Field label="Name" wide>
              {(id) => (
                <input
                  id={id}
                  value={edit.name}
                  maxLength={40}
                  onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                />
              )}
            </Field>
            <Field label="Role">
              {(id) => (
                <select id={id} value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}>
                  {Object.entries(ROLES).map(([k, r]) => (
                    <option key={k} value={k}>
                      {r.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={a.isLive && edit.id ? 'New 4-digit PIN (leave empty to keep)' : '4-digit PIN'}>
              {(id) => (
                <input
                  id={id}
                  inputMode="numeric"
                  maxLength={4}
                  value={edit.pin}
                  onChange={(e) => setEdit({ ...edit, pin: e.target.value.replace(/\D/g, '') })}
                />
              )}
            </Field>
            <div className="a-field">
              <span className="a-lbl">Active</span>
              <Toggle on={edit.active} label="Active" onChange={(v) => setEdit({ ...edit, active: v })} />
            </div>
            <div className="a-field">
              <span className="a-lbl">Two-step verification</span>
              <Toggle on={edit.twofa} label="Two-step verification" onChange={(v) => setEdit({ ...edit, twofa: v })} />
            </div>
          </div>
          <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>
            {ROLES[edit.role].note}.
          </p>
        </Drawer>
      )}
    </Card>
  );
}

function Row({ label, allowed, roles }) {
  return (
    <tr>
      <td>{label}</td>
      {roles.map((r) => (
        <td key={r}>
          {allowed.includes(r) ? (
            <span className="a-yes" aria-label="Allowed">
              ✓
            </span>
          ) : (
            <span className="a-no" aria-label="Not allowed">
              —
            </span>
          )}
        </td>
      ))}
    </tr>
  );
}

function Roles() {
  const roles = Object.keys(ROLES);
  return (
    <Card
      title="Roles and permissions"
      sub="Least privilege by default. Production enforces these on the server for every request."
      pad={false}
    >
      <div className="a-table-wrap" style={{ marginTop: 12 }}>
        <table className="a-table a-matrix">
          <thead>
            <tr>
              <th>Area</th>
              {roles.map((r) => (
                <th key={r}>{ROLES[r].label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MODULES.map(([k, l]) => (
              <Row key={k} label={l} allowed={ACCESS[k]} roles={roles} />
            ))}
            <tr>
              <td colSpan={roles.length + 1} className="a-sec" style={{ padding: '14px 12px 4px', margin: 0 }}>
                Sensitive actions
              </td>
            </tr>
            {ACTIONS.map(([k, l]) => (
              <Row key={k} label={l} allowed={CAN[k]} roles={roles} />
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Audit({ q }) {
  const [who, setWho] = useState('all');
  const list = read('audit', []);
  const people = [...new Set(list.map((x) => x.who))];
  const s = q.trim().toLowerCase();
  const shown = list.filter(
    (x) => (who === 'all' || x.who === who) && (!s || `${x.action} ${x.target} ${x.detail}`.toLowerCase().includes(s)),
  );
  return (
    <Card
      title="Audit trail"
      sub="Every sign-in and change in the console, newest first. Kept for the last 600 events in this preview."
      pad={false}
      actions={
        <>
          <select className="a-in" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Filter by person">
            <option value="all">Everyone</option>
            {people.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          <button
            className="a-btn sm"
            onClick={() =>
              download(
                'imperial-audit.csv',
                toCSV(
                  shown.map((x) => ({
                    time: new Date(x.at).toISOString(),
                    person: x.who,
                    role: x.role,
                    action: x.action,
                    target: x.target,
                    detail: x.detail,
                  })),
                ),
              )
            }
          >
            <Download size={14} /> CSV
          </button>
        </>
      }
    >
      {shown.length ? (
        <div className="a-table-wrap" style={{ marginTop: 12, maxHeight: 560, overflowY: 'auto' }}>
          <table className="a-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Who</th>
                <th>Action</th>
                <th>On</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((x) => (
                <tr key={x.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{fmtDT(x.at)}</td>
                  <td>
                    {x.who}
                    <br />
                    <small className="muted">{ROLES[x.role]?.label}</small>
                  </td>
                  <td>
                    <b>{x.action}</b>
                  </td>
                  <td>{x.target}</td>
                  <td>
                    <small>{x.detail}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty icon={ScrollText} title="No events yet" />
      )}
    </Card>
  );
}
