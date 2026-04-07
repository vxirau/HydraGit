import type { ReactNode } from "react";
import {
  GeneralSettingsIcon,
  ImportSettingsIcon,
  IntegrationsSettingsIcon,
  ProfilesSettingsIcon,
  SshSettingsIcon,
} from "./SettingsIcons";
import type { SettingsSection } from "./settingsShared";

interface SettingsSidebarNavProps {
  activeSection: SettingsSection;
  onSelectSection: (section: SettingsSection) => void;
}

export function SettingsSidebarNav({
  activeSection,
  onSelectSection,
}: SettingsSidebarNavProps) {
  return (
    <aside className="settingsSidebar">
      <div>
        <div className="sectionTitle">Settings</div>
        <h2>Preferences</h2>
        <p>Configure HydraGit defaults, inspect the current identity, and manage client imports.</p>
      </div>

      <NavButton
        active={activeSection === "general"}
        icon={<GeneralSettingsIcon />}
        title="General"
        description="Desktop behavior and Git defaults"
        onClick={() => onSelectSection("general")}
      />
      <NavButton
        active={activeSection === "profiles"}
        icon={<ProfilesSettingsIcon />}
        title="Profiles"
        description="Current identity and workspace context"
        onClick={() => onSelectSection("profiles")}
      />
      <NavButton
        active={activeSection === "ssh"}
        icon={<SshSettingsIcon />}
        title="SSH"
        description="Keys, agent usage, and transport defaults"
        onClick={() => onSelectSection("ssh")}
      />
      <NavButton
        active={activeSection === "integrations"}
        icon={<IntegrationsSettingsIcon />}
        title="Integrations"
        description="Provider accounts and hosted service connections"
        onClick={() => onSelectSection("integrations")}
      />
      <NavButton
        active={activeSection === "import"}
        icon={<ImportSettingsIcon />}
        title="Import"
        description="Bring in workspaces from other clients"
        onClick={() => onSelectSection("import")}
      />
    </aside>
  );
}

function NavButton({
  active,
  icon,
  title,
  description,
  onClick,
}: {
  active: boolean;
  icon: ReactNode;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      className={`settingsNavItem ${active ? "isActive" : ""}`}
      type="button"
      onClick={onClick}
    >
      <span className="settingsNavLead">
        {icon}
        <span>
          <strong>{title}</strong>
          <span>{description}</span>
        </span>
      </span>
    </button>
  );
}
