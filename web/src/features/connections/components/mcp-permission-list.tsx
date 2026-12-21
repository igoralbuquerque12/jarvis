import type { McpPermission } from '../../../types/api';
import { MCP_PERMISSION_OPTIONS } from '../mcp-permissions';

interface McpPermissionListProps {
  value: McpPermission[];
  onChange: (next: McpPermission[]) => void;
  disabled?: boolean;
}

/** One switch per tool group a connected app may use. */
export function McpPermissionList({
  value,
  onChange,
  disabled = false,
}: McpPermissionListProps) {
  function toggle(permission: McpPermission) {
    onChange(
      value.includes(permission)
        ? value.filter((item) => item !== permission)
        : MCP_PERMISSION_OPTIONS.map((option) => option.value).filter(
            (item) => item === permission || value.includes(item),
          ),
    );
  }

  return (
    <ul className="perm-list">
      {MCP_PERMISSION_OPTIONS.map((option) => {
        const checked = value.includes(option.value);
        const labelId = `perm-${option.value}`;

        return (
          <li key={option.value} className="perm-list__item">
            <div className="perm-list__text">
              <span id={labelId} className="perm-list__label">
                {option.label}
              </span>
              <span className="perm-list__description">
                {option.description}
              </span>
              {option.warning && checked ? (
                <span className="perm-list__warning">{option.warning}</span>
              ) : null}
            </div>
            <button
              type="button"
              role="switch"
              className="switch"
              aria-checked={checked}
              aria-labelledby={labelId}
              disabled={disabled}
              onClick={() => toggle(option.value)}
            />
          </li>
        );
      })}
    </ul>
  );
}
