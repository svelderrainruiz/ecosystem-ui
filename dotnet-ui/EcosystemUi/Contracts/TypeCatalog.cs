using System.Text.Json;

namespace EcosystemUi.Contracts;

/** A node of a form built from the type definitions: a group of fields, or a leaf an operator fills. */
public abstract record FormNode(string Path, string Label, string Kind, string Labview);

public sealed record GroupNode(string Path, string Label, List<FormNode> Children) : FormNode(Path, Label, "cluster", "Cluster");

public sealed record LeafNode(string Path, string Label, string Kind, string Labview, IReadOnlyList<string> Items) : FormNode(Path, Label, Kind, Labview);

/** Reads `types/types.json` and resolves a type into a tree of form nodes (a reference to a named type becomes the node of that type). */
public sealed class TypeCatalog
{
    private const int MaxDepth = 16;
    private readonly Dictionary<string, TypeDef> byName;

    public IReadOnlyCollection<TypeDef> Types => byName.Values;

    private TypeCatalog(IEnumerable<TypeDef> types) => byName = types.ToDictionary(t => t.Typedef, StringComparer.Ordinal);

    public static TypeCatalog Load(string path)
    {
        var types = JsonSerializer.Deserialize<List<TypeDef>>(File.ReadAllText(path), TypeModel.Json)
            ?? throw new InvalidDataException($"{path}: no type definition found");
        return new TypeCatalog(types);
    }

    public TypeDef Require(string name) =>
        byName.TryGetValue(name, out var type) ? type : throw new InvalidDataException($"{name}: no such type definition");

    /** The form of a named type; `depth` guards against a cycle of references. */
    public GroupNode Form(string name, int depth = 0)
    {
        var type = Require(name);
        var children = type.Fields?.Select(field => Node(field, name, depth + 1)).ToList() ?? [];
        return new GroupNode(name, name, children);
    }

    private FormNode Node(Field field, string root, int depth, string? name = null)
    {
        if (depth > MaxDepth) throw new InvalidDataException($"{root}: a reference nests deeper than {MaxDepth}");
        var field2 = name ?? field.Name;
        var path = string.IsNullOrEmpty(field2) ? $"{root}[]" : $"{root}.{field2}";
        var label = string.IsNullOrEmpty(field2) ? root : field2;
        if (field.Typedef is not null)
        {
            var type = Require(field.Typedef);
            var label2 = string.IsNullOrEmpty(field2) ? field.Typedef! : field2;
            if (type.Kind == "cluster")
                return new GroupNode(path, label2, type.Fields?.Select(f => Node(f, path, depth + 1)).ToList() ?? []);
            return new LeafNode(path, label2, type.Kind, type.Labview, type.Items ?? []);
        }
        return field.Kind switch
        {
            "cluster" => new GroupNode(path, label, field.Fields?.Select(f => Node(f, path, depth + 1)).ToList() ?? []),
            "enum" => new LeafNode(path, label, "enum", field.Labview, field.Items ?? []),
            "array" => new GroupNode(path, label, field.Element is null ? [] : [Node(field.Element, path, depth + 1, "")]),
            _ => new LeafNode(path, label, field.Kind, field.Labview, [])
        };
    }
}
