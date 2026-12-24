using System.Text.Json;
using System.Text.Json.Serialization;

namespace EcosystemUi.Contracts;

/** One field of a cluster, or the element of an array, of a document of the schema `ecosystem-ui/typedef@1`. */
public sealed class Field
{
    public string? Name { get; set; }
    public string Kind { get; set; } = "";
    public string Labview { get; set; } = "";
    public string? Typedef { get; set; }
    public List<string>? Items { get; set; }
    public List<Field>? Fields { get; set; }
    public Field? Element { get; set; }
}

/** A type definition of the UI, the JSON string of issue 3 and of `types/types.json`. */
public sealed class TypeDef
{
    public string Schema { get; set; } = "";
    public string Typedef { get; set; } = "";
    public string File { get; set; } = "";
    public bool Strict { get; set; }
    public string Kind { get; set; } = "";
    public string Labview { get; set; } = "";
    public List<string>? Items { get; set; }
    public List<Field>? Fields { get; set; }
    public Field? Element { get; set; }
}

public static class TypeModel
{
    public static readonly JsonSerializerOptions Json = new()
    {
        PropertyNameCaseInsensitive = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = true
    };
}
