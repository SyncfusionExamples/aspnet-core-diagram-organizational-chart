using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.RazorPages;

public class IndexModel : PageModel
{
    private const string DefaultAccentColor = "#526b7a";
    private const string DefaultPlaceholderImage = "/images/image.png";
    private const string AvatarFolder = "images/avatars";
    private static readonly IReadOnlyDictionary<string, string> SectionColors =
        new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["network-security-team-1"] = "#2563eb",
            ["network-security-team-2"] = "#0f766e",
            ["network-security-team-3"] = "#7c3aed",
            ["network-security-team-3-network"] = "#7c3aed",
            ["network-security-team-3-datacentre"] = "#0891b2",
            ["network-security-team-3-security"] = "#dc2626",
            ["customer-experience-manager"] = "#ea580c",
            ["project-coordinator-1"] = "#0d9488",
            ["project-coordinator-2"] = "#06b6d4",
            ["branch-rollout"] = "#ea580c",
            ["project-management"] = "#4f46e5",
            ["passive-team"] = "#9333ea",
            ["compute-virtualization-team"] = "#0284c7",
            ["storage-backup-team"] = "#d97706",
            ["collaboration-team"] = "#db2777",
            ["immediate-response-team"] = "#16a34a",
            ["field-management-services"] = "#2563eb",
            ["fms-lic-firewall"] = "#dc2626",
            ["fms-lic-pan-india"] = "#d97706",
            ["fms-lic-aci"] = "#7c3aed",
            ["fms-lic-new"] = "#0284c7",
            ["fms-lic-sdm"] = "#db2777",
            ["fms-bob-compute"] = "#16a34a",
            ["fms-bob-network"] = "#0f766e",
            ["fms-bob-wireless"] = "#0891b2",
            ["fms-axis"] = "#4f46e5",
            ["fms-edwl"] = "#9333ea",
            ["fms-sci"] = "#ea580c",
            ["fms-bench"] = "#64748b"
        };
    private readonly IWebHostEnvironment _environment;

    public IndexModel(IWebHostEnvironment environment)
    {
        _environment = environment;
    }

    public List<EmployeeInfo> Data { get; private set; } = new();
    public int RoleCount { get; private set; }
    public int TotalNodeCount { get; private set; }

    /// <summary>Entries that have at least one direct report.</summary>
    public int TeamCount { get; private set; }

    /// <summary>Entries without direct reports.</summary>
    public int PositionCount { get; private set; }

    public void OnGet()
    {
        var dataPath = Path.Combine(_environment.WebRootPath, "data", "org-chart.json");
        var json = System.IO.File.ReadAllText(dataPath);
        var employees = JsonSerializer.Deserialize<List<EmployeeInfo>>(json)
            ?? throw new InvalidDataException("The organization chart data file is empty or invalid.");

        ValidateEmployees(employees);
        RoleCount = employees.Count;
        TotalNodeCount = employees.Count;

        var employeesById = employees.ToDictionary(employee => employee.Id, StringComparer.Ordinal);
        foreach (var employee in employees)
        {
            var ancestor = employee;
            var visited = new HashSet<string>(StringComparer.Ordinal);
            var accentColor = DefaultAccentColor;

            while (true)
            {
                if (!visited.Add(ancestor.Id))
                {
                    throw new InvalidDataException(
                        $"The organization chart contains a reporting cycle involving '{ancestor.Id}'.");
                }

                if (SectionColors.TryGetValue(ancestor.Id, out var sectionColor))
                {
                    accentColor = sectionColor;
                    break;
                }

                if (string.IsNullOrWhiteSpace(ancestor.ReportingPerson))
                {
                    break;
                }

                ancestor = employeesById[ancestor.ReportingPerson];
            }

            employee.AccentColor = accentColor;
        }

        var reportCounts = employees
            .Where(employee => !string.IsNullOrWhiteSpace(employee.ReportingPerson))
            .GroupBy(employee => employee.ReportingPerson)
            .ToDictionary(group => group.Key, group => group.Count(), StringComparer.Ordinal);

        TeamCount = employees.Count(employee => reportCounts.ContainsKey(employee.Id));
        PositionCount = employees.Count - TeamCount;

        var avatars = GetAvatarUrls();
        var defaultImageUrl = Url.Content("~/images/image.png");
        foreach (var employee in employees)
        {
            employee.Image = ResolveImage(employee, avatars, defaultImageUrl);
            employee.ReportCount = reportCounts.TryGetValue(employee.Id, out var count) ? count : 0;
            employee.Department = GetDepartment(employee, employeesById);

            if (string.IsNullOrWhiteSpace(employee.Designation) &&
                reportCounts.TryGetValue(employee.Id, out var directReports))
            {
                employee.Designation = directReports == 1
                    ? "1 direct report"
                    : $"{directReports} direct reports";
            }
        }

        Data = employees;
    }

    // Display label for the card footer: leadership for the top two levels, "Department" for the
    // teams that report to the VP, and the owning department's name for everything below.
    private static string GetDepartment(EmployeeInfo employee, IReadOnlyDictionary<string, EmployeeInfo> employeesById)
    {
        var chain = new List<EmployeeInfo> { employee };
        var current = employee;
        while (!string.IsNullOrWhiteSpace(current.ReportingPerson) && chain.Count <= employeesById.Count)
        {
            current = employeesById[current.ReportingPerson];
            chain.Add(current);
        }

        var depth = chain.Count - 1;
        return depth switch
        {
            <= 1 => "Leadership",
            2 => "Department",
            _ => chain[chain.Count - 3].Name
        };
    }

    // Placeholder portraits from wwwroot/images/avatars (any .svg, .png, .jpg or .webp files).
    private List<string> GetAvatarUrls()
    {
        var folder = Path.Combine(_environment.WebRootPath, "images", "avatars");
        if (!Directory.Exists(folder))
        {
            return new List<string>();
        }

        var extensions = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".svg", ".png", ".jpg", ".jpeg", ".webp" };
        return Directory.EnumerateFiles(folder)
            .Where(file => extensions.Contains(Path.GetExtension(file)))
            .Select(file => Path.GetFileName(file))
            .OrderBy(name => name, StringComparer.Ordinal)
            .Select(name => Url.Content($"~/{AvatarFolder}/{name}"))
            .ToList();
    }

    // A real photo set in the data wins; the generic placeholder is replaced by a stable avatar per id.
    // Root-relative URLs are resolved against the path base so they also work under a sub-path.
    private string ResolveImage(EmployeeInfo employee, IReadOnlyList<string> avatars, string defaultImageUrl)
    {
        var configured = employee.Image?.Trim() ?? string.Empty;
        var isPlaceholder = string.IsNullOrEmpty(configured) ||
            string.Equals(configured, DefaultPlaceholderImage, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(configured, "~" + DefaultPlaceholderImage, StringComparison.OrdinalIgnoreCase);

        if (!isPlaceholder)
        {
            if (Uri.TryCreate(configured, UriKind.Absolute, out var absolute) &&
                (absolute.Scheme == Uri.UriSchemeHttps || absolute.Scheme == Uri.UriSchemeHttp))
            {
                return configured;
            }

            return Url.Content(configured.StartsWith('~') ? configured : "~/" + configured.TrimStart('/'));
        }

        return avatars.Count == 0 ? defaultImageUrl : avatars[(int)(StableHash(employee.Id) % (uint)avatars.Count)];
    }

    // FNV-1a: string.GetHashCode() is randomised per process, this keeps each person's avatar fixed.
    private static uint StableHash(string value)
    {
        var hash = 2166136261u;
        foreach (var character in value)
        {
            hash = unchecked((hash ^ character) * 16777619u);
        }

        return hash;
    }

    private static void ValidateEmployees(IReadOnlyCollection<EmployeeInfo> employees)
    {
        if (employees.Count == 0)
        {
            throw new InvalidDataException("The organization chart must contain at least one employee.");
        }

        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var employee in employees)
        {
            if (string.IsNullOrWhiteSpace(employee.Id) || string.IsNullOrWhiteSpace(employee.Name))
            {
                throw new InvalidDataException("Every employee must have an id and name.");
            }

            if (!ids.Add(employee.Id))
            {
                throw new InvalidDataException($"The organization chart contains duplicate employee id '{employee.Id}'.");
            }
        }

        var roots = employees.Where(employee => string.IsNullOrWhiteSpace(employee.ReportingPerson)).ToList();
        if (roots.Count != 1)
        {
            throw new InvalidDataException("The organization chart must contain exactly one root employee.");
        }

        foreach (var employee in employees)
        {
            if (!string.IsNullOrWhiteSpace(employee.ReportingPerson) && !ids.Contains(employee.ReportingPerson))
            {
                throw new InvalidDataException(
                    $"Employee '{employee.Id}' refers to missing manager '{employee.ReportingPerson}'.");
            }
        }
    }
}

public sealed class EmployeeInfo
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = string.Empty;

    [JsonPropertyName("name")]
    public string Name { get; set; } = string.Empty;

    [JsonPropertyName("reportingPerson")]
    public string ReportingPerson { get; set; } = string.Empty;

    [JsonPropertyName("imageUrl")]
    public string Image { get; set; } = string.Empty;

    [JsonPropertyName("designation")]
    public string Designation { get; set; } = string.Empty;

    public string AccentColor { get; set; } = string.Empty;

    /// <summary>Display-only: department label shown in the card footer.</summary>
    public string Department { get; set; } = string.Empty;

    /// <summary>Display-only: number of direct reports.</summary>
    public int ReportCount { get; set; }
}
