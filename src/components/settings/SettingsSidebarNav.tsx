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
      </div>

      <NavButton
        active={activeSection === "general"}
        icon={<GeneralSettingsIcon />}
        title="General"
        onClick={() => onSelectSection("general")}
      />
      <NavButton
        active={activeSection === "profiles"}
        icon={<ProfilesSettingsIcon />}
        title="Profiles"
        onClick={() => onSelectSection("profiles")}
      />
      <NavButton
        active={activeSection === "ssh"}
        icon={<SshSettingsIcon />}
        title="SSH"
        onClick={() => onSelectSection("ssh")}
      />
      <NavButton
        active={activeSection === "integrations"}
        icon={<IntegrationsSettingsIcon />}
        title="Integrations"
        onClick={() => onSelectSection("integrations")}
      />
      <NavButton
        active={activeSection === "import"}
        icon={<ImportSettingsIcon />}
        title="Import"
        onClick={() => onSelectSection("import")}
      />
    </aside>
  );
}

function NavButton({
  active,
  icon,
  title,
  onClick,
}: {
  active: boolean;
  icon: ReactNode;
  title: string;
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
        </span>
      </span>
    </button>
  );
}
