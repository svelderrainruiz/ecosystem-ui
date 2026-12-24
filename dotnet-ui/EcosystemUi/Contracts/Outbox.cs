using System.Text.Json;

namespace EcosystemUi.Contracts;

/** The outbox of the operator's own profile: the name of a file is a unique label (the UTC stamp and a random suffix) that tells nothing of its content; the kind (message, approve, reject) is inside the file, which holds no credential. */

/** A message to the lead, or a decision of the operator as approver, written as one JSON line in the local outbox. */
public static class Outbox
{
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
}
