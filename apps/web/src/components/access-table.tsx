import { PERMISSIONS, type Role, ROLE_LABEL, RoleSchema } from '@tarnfield/shared';
import { Tick } from './icons';

/** Read from the list the server enforces, so it cannot promise what a role does not have. */
export const AccessTable = ({ role: own }: { role: Role }) => (
  <section className="mt-10">
    <h2>What else each role can see and do</h2>
    <p className="text-soft">You are signed in as the {ROLE_LABEL[own]}.</p>
    {/* Positioned, so the words for screen readers inside it scroll along and do not widen the page. */}
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-200 text-left">
        <thead>
          <tr className="align-bottom text-sm">
            <th className="py-2 pr-4">Permission</th>
            {RoleSchema.options.map((role) => (
              <th key={role} className={`w-24 px-2 py-2 ${role === own ? 'bg-tint' : ''}`}>
                {ROLE_LABEL[role]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {Object.entries(PERMISSIONS).map(([permission, { label, roles }]) => (
            <tr key={permission}>
              <th scope="row" className="py-2.5 pr-4 font-normal">
                {label}
              </th>
              {RoleSchema.options.map((role) => (
                <td key={role} className={`px-2 py-2.5 ${role === own ? 'bg-tint' : ''}`}>
                  {roles.includes(role) ? (
                    <Tick label="Yes" />
                  ) : (
                    <span className="sr-only">No</span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </section>
);
