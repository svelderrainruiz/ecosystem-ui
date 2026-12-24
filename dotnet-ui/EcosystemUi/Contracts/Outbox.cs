using System.Globalization;
using System.Text.Json;

namespace EcosystemUi.Contracts;

/** The outbox of the operator's own profile: the name of a file is a unique label (the UTC stamp and a random suffix) that tells nothing of its content; the kind (message, approve, reject) is inside the file, which holds no credential. */

/** A message to the lead, or a decision of the operator as approver, written as one JSON line in the local outbox. */
public static class Outbox
{
    /** The last lines of the outbox, newest first. */
    public sealed record SentLine(DateTimeOffset? At, string Kind, string Subject);

    public static string Folder()
    {
        var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var root = string.IsNullOrEmpty(local) ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".local", "share") : local;
        return Path.Combine(root, "EcosystemUi", "outbox");
    }

    public static string Write(string kind, string subject, string version)
    {
        Directory.CreateDirectory(Folder());
        var stamp = DateTimeOffset.UtcNow;
        var path = Path.Combine(Folder(), $"{stamp:yyyyMMddTHHmmssfffZ}-{Guid.NewGuid():N}.json");
        var line = new { schema = "ecosystem-ui/outbox@1", kind, subject, version, at = stamp };
        File.WriteAllText(path, JsonSerializer.Serialize(line, TypeModel.Json));
        return path;
    }

    /** The newest `count` lines of the outbox by their names (the UTC stamp leads the name); a line that cannot be read is listed as unreadable. */
    public static IReadOnlyList<SentLine> Recent(int count)
    {
        var folder = Folder();
        if (!Directory.Exists(folder)) return Array.Empty<SentLine>();
        var lines = new List<SentLine>();
        foreach (var file in Directory.GetFiles(folder, "*.json").OrderByDescending(Path.GetFileName).Take(count))
        {
            try
            {
                using var document = JsonDocument.Parse(File.ReadAllText(file));
                var root = document.RootElement;
                string? Get(string key) => root.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
                DateTimeOffset? at = root.TryGetProperty("at", out var stamp) && stamp.ValueKind == JsonValueKind.String && DateTimeOffset.TryParse(stamp.GetString(), CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed) ? parsed : null;
                lines.Add(new SentLine(at, Get("kind") ?? "unreadable", Get("subject") ?? ""));
            }
            catch (Exception)
            {
                lines.Add(new SentLine(null, "unreadable", ""));
            }
        }
        return lines;
    }
}
