import { useState, useEffect } from "react";
import { Form, Link, redirect, useFetcher } from "react-router";
import { z } from "zod";
import { ScanSearch } from "lucide-react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Layout } from "~/components/layout";
import { requireUser } from "~/lib/auth.server";
import { createServerClient } from "~/lib/supabase.server";
import type { Route } from "./+types/$artworkId.edit";

// Color palette schema for artwork metadata
const colorPaletteSchema = z.object({
  temperature: z.enum(["warm", "cool", "neutral", "mixed"]).nullable(),
  saturation: z.enum(["vibrant", "muted", "monochromatic"]).nullable(),
  brightness: z.enum(["light", "dark", "high-contrast"]).nullable(),
  dominantColors: z.array(z.string()).default([]),
}).nullable();

// Metadata schema for artwork analysis
const metadataSchema = z.object({
  artMovement: z.array(z.string()).default([]),
  timePeriod: z.string().nullable(),
  genre: z.string().nullable(),
  subjectTags: z.array(z.string()).default([]),
  colorPalette: colorPaletteSchema,
  complexity: z.enum(["simple", "moderate", "complex"]).nullable(),
  representationalLevel: z.enum(["photorealistic", "realistic", "stylized", "semi-abstract", "abstract"]).nullable(),
  mood: z.array(z.string()).default([]),
  medium: z.string().nullable(),
  brushwork: z.enum(["smooth", "visible", "impasto", "flat", "gestural", "mixed"]).nullable(),
}).nullable();

type Metadata = z.infer<typeof metadataSchema>;
type ColorPalette = z.infer<typeof colorPaletteSchema>;

export function meta({ data }: Route.MetaArgs) {
  const title = data?.artwork?.title || "Edit Artwork";
  return [{ title: `Edit ${title} - museo.` }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const { supabase } = createServerClient(request);

  const { data: artwork, error } = await supabase
    .from("artworks")
    .select(`
      *,
      collection:collections(id, title, creator_id)
    `)
    .eq("id", params.artworkId)
    .single();

  if (error || !artwork) {
    throw new Response("Artwork not found", { status: 404 });
  }

  const isContributor = artwork.contributor_id === user.id;
  const isCollectionOwner = (artwork.collection as any)?.creator_id === user.id;

  if (!isContributor && !isCollectionOwner) {
    throw new Response("Access denied", { status: 403 });
  }

  return { artwork, collection: artwork.collection };
}

export async function action({ request, params }: Route.ActionArgs) {
  const user = await requireUser(request);
  const { supabase } = createServerClient(request);

  // Get artwork to check permissions
  const { data: artwork } = await supabase
    .from("artworks")
    .select(`*, collection:collections(id, creator_id)`)
    .eq("id", params.artworkId)
    .single();

  if (!artwork) {
    return { error: "Artwork not found" };
  }

  const isContributor = artwork.contributor_id === user.id;
  const isCollectionOwner = (artwork.collection as any)?.creator_id === user.id;

  if (!isContributor && !isCollectionOwner) {
    return { error: "Access denied" };
  }

  const formData = await request.formData();
  const intent = formData.get("intent") as string;

  // Handle analyze intent
  if (intent === "analyze") {
    const baseUrl = new URL(request.url).origin;
    const analyzeResponse = await fetch(`${baseUrl}/api/analyze-artwork`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageData: artwork.image_data }),
    });

    if (!analyzeResponse.ok) {
      const errorData = await analyzeResponse.json();
      return { error: errorData.error || "Failed to analyze artwork" };
    }

    const analysis = await analyzeResponse.json();

    // Update artwork with analysis results
    const updateData: Record<string, unknown> = {
      metadata_analyzed: true,
    };

    // Update identification fields if AI identified the artwork
    if (analysis.identified) {
      if (analysis.title) updateData.title = analysis.title;
      if (analysis.artistName) updateData.artist_name = analysis.artistName;
      if (analysis.description) updateData.description = analysis.description;
      if (analysis.yearCreated) updateData.year_created = analysis.yearCreated;
    }

    // Update metadata fields
    if (analysis.metadata) {
      const meta = analysis.metadata;
      if (meta.artMovement) updateData.art_movement = meta.artMovement;
      if (meta.timePeriod) updateData.time_period = meta.timePeriod;
      if (meta.genre) updateData.genre = meta.genre;
      if (meta.subjectTags) updateData.subject_tags = meta.subjectTags;
      if (meta.colorPalette) updateData.color_palette = meta.colorPalette;
      if (meta.complexity) updateData.complexity = meta.complexity;
      if (meta.representationalLevel) updateData.representational_level = meta.representationalLevel;
      if (meta.mood) updateData.mood = meta.mood;
      if (meta.medium) updateData.medium = meta.medium;
      if (meta.brushwork) updateData.brushwork = meta.brushwork;
    }

    const { error: updateError } = await supabase
      .from("artworks")
      .update(updateData)
      .eq("id", params.artworkId);

    if (updateError) {
      console.error("Update error:", updateError);
      return { error: "Failed to save analysis results" };
    }

    return { success: true, analyzed: true };
  }

  const title = formData.get("title") as string;
  const artistName = formData.get("artistName") as string;
  const description = formData.get("description") as string;
  const yearCreatedStr = formData.get("yearCreated") as string;
  const metadataStr = formData.get("metadata") as string;

  if (!title?.trim()) {
    return { error: "Title is required" };
  }

  // Parse yearCreated if present
  const yearCreated = yearCreatedStr ? parseInt(yearCreatedStr, 10) : null;

  // Parse metadata if present
  let metadata;
  if (metadataStr) {
    try {
      metadata = JSON.parse(metadataStr);
    } catch {
      // Ignore invalid JSON
    }
  }

  // Build the update object
  const updateData: Record<string, unknown> = {
    title: title.trim(),
    artist_name: artistName?.trim() || null,
    description: description?.trim() || null,
    year_created: yearCreated && !isNaN(yearCreated) ? yearCreated : null,
  };

  // Add metadata fields if available
  if (metadata) {
    updateData.art_movement = metadata.artMovement || null;
    updateData.time_period = metadata.timePeriod || null;
    updateData.genre = metadata.genre || null;
    updateData.subject_tags = metadata.subjectTags || null;
    updateData.color_palette = metadata.colorPalette || null;
    updateData.complexity = metadata.complexity || null;
    updateData.representational_level = metadata.representationalLevel || null;
    updateData.mood = metadata.mood || null;
    updateData.medium = metadata.medium || null;
    updateData.brushwork = metadata.brushwork || null;
  }

  const { error } = await supabase
    .from("artworks")
    .update(updateData)
    .eq("id", params.artworkId);

  if (error) {
    console.error("Update error:", error);
    return { error: "Failed to update artwork" };
  }

  return redirect(`/artwork/${params.artworkId}`);
}

export default function EditArtwork({ loaderData, actionData }: Route.ComponentProps) {
  const { artwork, collection } = loaderData;
  const analyzeFetcher = useFetcher();
  const [showExtractConfirm, setShowExtractConfirm] = useState(false);

  // Initialize form state from artwork data
  const [title, setTitle] = useState(artwork.title || "");
  const [artistName, setArtistName] = useState(artwork.artist_name || "");
  const [description, setDescription] = useState(artwork.description || "");
  const [yearCreated, setYearCreated] = useState<string>(artwork.year_created?.toString() || "");

  // Initialize metadata from artwork
  const initialMetadata: Metadata = {
    artMovement: artwork.art_movement || [],
    timePeriod: artwork.time_period || null,
    genre: artwork.genre || null,
    subjectTags: artwork.subject_tags || [],
    colorPalette: artwork.color_palette as ColorPalette || null,
    complexity: artwork.complexity || null,
    representationalLevel: artwork.representational_level || null,
    mood: artwork.mood || [],
    medium: artwork.medium || null,
    brushwork: artwork.brushwork || null,
  };
  const [metadata, setMetadata] = useState<Metadata>(initialMetadata);

  const hasMetadata = artwork.metadata_analyzed ||
    metadata?.genre ||
    (metadata?.artMovement && metadata.artMovement.length > 0);

  const isAnalyzing = analyzeFetcher.state === "submitting";
  const analyzeError = analyzeFetcher.data?.error;
  const analyzeSuccess = analyzeFetcher.data?.analyzed;

  // Show toast when analysis completes
  useEffect(() => {
    if (analyzeSuccess) {
      setShowExtractConfirm(false);
      toast.success("Visual metadata extracted successfully. Reload the page to see updated values.");
    }
  }, [analyzeSuccess]);

  return (
    <Layout
      rightContent={
        <Button variant="ghost" asChild>
          <Link to={`/artwork/${artwork.id}`} viewTransition>Cancel</Link>
        </Button>
      }
    >
      <main className="max-w-2xl mx-auto px-4 py-12">
        <div className="text-center mb-8">
          <h1 className="font-serif text-3xl font-semibold text-foreground mb-2">
            Edit Artwork
          </h1>
          <p className="text-muted-foreground">
            Update details for "{artwork.title}"
          </p>
        </div>

        <Form method="post" className="space-y-8">
          {actionData?.error && (
            <div className="bg-destructive/10 text-destructive text-sm p-3 rounded border border-destructive/20">
              {actionData.error}
            </div>
          )}

          {metadata && <input type="hidden" name="metadata" value={JSON.stringify(metadata)} />}

          {/* Preview Image */}
          <Card>
            <CardHeader>
              <CardTitle className="font-serif">Image</CardTitle>
              <CardDescription>
                Image cannot be changed after upload
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="bg-muted rounded overflow-hidden">
                <img
                  src={artwork.image_data}
                  alt={artwork.title}
                  className="w-full h-auto max-h-64 object-contain"
                />
              </div>
            </CardContent>
          </Card>

          {/* Artwork Details */}
          <Card>
            <CardHeader>
              <CardTitle className="font-serif">Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="title">Title *</Label>
                <Input
                  id="title"
                  name="title"
                  required
                  placeholder="Name of the artwork"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="artistName">Artist Name</Label>
                <Input
                  id="artistName"
                  name="artistName"
                  placeholder="Who created this piece?"
                  value={artistName}
                  onChange={(e) => setArtistName(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  name="description"
                  rows={3}
                  placeholder="Any context or notes about this piece..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="yearCreated">Year Created</Label>
                <Input
                  id="yearCreated"
                  name="yearCreated"
                  type="number"
                  min="1"
                  max="2100"
                  placeholder="e.g., 1889"
                  value={yearCreated}
                  onChange={(e) => setYearCreated(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          {/* Metadata Section */}
          {hasMetadata && metadata && (
            <Card>
              <CardHeader>
                <CardTitle className="font-serif">Visual Analysis</CardTitle>
                <CardDescription>
                  Edit the visual metadata for preference analysis
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Style & Era */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="genre">Genre</Label>
                    <Select
                      value={metadata.genre || ""}
                      onValueChange={(value) => setMetadata(prev => prev ? { ...prev, genre: value } : null)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select genre" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="History Painting">History Painting</SelectItem>
                        <SelectItem value="Portrait">Portrait</SelectItem>
                        <SelectItem value="Genre Scene">Genre Scene</SelectItem>
                        <SelectItem value="Landscape">Landscape</SelectItem>
                        <SelectItem value="Seascape">Seascape</SelectItem>
                        <SelectItem value="Cityscape">Cityscape</SelectItem>
                        <SelectItem value="Still Life">Still Life</SelectItem>
                        <SelectItem value="Animal">Animal</SelectItem>
                        <SelectItem value="Abstract">Abstract</SelectItem>
                        <SelectItem value="Religious">Religious</SelectItem>
                        <SelectItem value="Mythological">Mythological</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="timePeriod">Time Period</Label>
                    <Select
                      value={metadata.timePeriod || ""}
                      onValueChange={(value) => setMetadata(prev => prev ? { ...prev, timePeriod: value } : null)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select time period" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Ancient">Ancient</SelectItem>
                        <SelectItem value="Medieval">Medieval</SelectItem>
                        <SelectItem value="Renaissance">Renaissance</SelectItem>
                        <SelectItem value="Baroque">Baroque</SelectItem>
                        <SelectItem value="18th Century">18th Century</SelectItem>
                        <SelectItem value="19th Century">19th Century</SelectItem>
                        <SelectItem value="Early 20th Century">Early 20th Century</SelectItem>
                        <SelectItem value="Late 20th Century">Late 20th Century</SelectItem>
                        <SelectItem value="Contemporary">Contemporary</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Art Movements */}
                <div className="space-y-2">
                  <Label>Art Movement(s)</Label>
                  <div className="flex flex-wrap gap-2">
                    {metadata.artMovement?.map((movement, idx) => (
                      <Badge key={idx} variant="secondary" className="gap-1">
                        {movement}
                        <button
                          type="button"
                          onClick={() => setMetadata(prev => prev ? {
                            ...prev,
                            artMovement: prev.artMovement?.filter((_, i) => i !== idx) || []
                          } : null)}
                          className="ml-1 hover:text-destructive"
                        >
                          ×
                        </button>
                      </Badge>
                    ))}
                  </div>
                  <Input
                    placeholder="Add movement and press Enter"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const value = e.currentTarget.value.trim();
                        if (value && !metadata.artMovement?.includes(value)) {
                          setMetadata(prev => prev ? {
                            ...prev,
                            artMovement: [...(prev.artMovement || []), value]
                          } : null);
                          e.currentTarget.value = '';
                        }
                      }
                    }}
                  />
                </div>

                {/* Visual Properties */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label>Complexity</Label>
                    <Select
                      value={metadata.complexity || ""}
                      onValueChange={(value) => setMetadata(prev => prev ? { ...prev, complexity: value as "simple" | "moderate" | "complex" } : null)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="simple">Simple</SelectItem>
                        <SelectItem value="moderate">Moderate</SelectItem>
                        <SelectItem value="complex">Complex</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label>Style Level</Label>
                    <Select
                      value={metadata.representationalLevel || ""}
                      onValueChange={(value) => setMetadata(prev => prev ? { ...prev, representationalLevel: value as "photorealistic" | "realistic" | "stylized" | "semi-abstract" | "abstract" } : null)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="photorealistic">Photorealistic</SelectItem>
                        <SelectItem value="realistic">Realistic</SelectItem>
                        <SelectItem value="stylized">Stylized</SelectItem>
                        <SelectItem value="semi-abstract">Semi-Abstract</SelectItem>
                        <SelectItem value="abstract">Abstract</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label>Brushwork</Label>
                    <Select
                      value={metadata.brushwork || ""}
                      onValueChange={(value) => setMetadata(prev => prev ? { ...prev, brushwork: value as "smooth" | "visible" | "impasto" | "flat" | "gestural" | "mixed" } : null)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="smooth">Smooth</SelectItem>
                        <SelectItem value="visible">Visible</SelectItem>
                        <SelectItem value="impasto">Impasto</SelectItem>
                        <SelectItem value="flat">Flat</SelectItem>
                        <SelectItem value="gestural">Gestural</SelectItem>
                        <SelectItem value="mixed">Mixed</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Color Palette */}
                {metadata.colorPalette && (
                  <div className="space-y-4">
                    <Label className="text-base font-medium">Color Palette</Label>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-2">
                        <Label className="text-sm text-muted-foreground">Temperature</Label>
                        <Select
                          value={metadata.colorPalette.temperature || ""}
                          onValueChange={(value) => setMetadata(prev => prev ? {
                            ...prev,
                            colorPalette: { ...prev.colorPalette!, temperature: value as "warm" | "cool" | "neutral" | "mixed" }
                          } : null)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="warm">Warm</SelectItem>
                            <SelectItem value="cool">Cool</SelectItem>
                            <SelectItem value="neutral">Neutral</SelectItem>
                            <SelectItem value="mixed">Mixed</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-2">
                        <Label className="text-sm text-muted-foreground">Saturation</Label>
                        <Select
                          value={metadata.colorPalette.saturation || ""}
                          onValueChange={(value) => setMetadata(prev => prev ? {
                            ...prev,
                            colorPalette: { ...prev.colorPalette!, saturation: value as "vibrant" | "muted" | "monochromatic" }
                          } : null)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="vibrant">Vibrant</SelectItem>
                            <SelectItem value="muted">Muted</SelectItem>
                            <SelectItem value="monochromatic">Monochromatic</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-2">
                        <Label className="text-sm text-muted-foreground">Brightness</Label>
                        <Select
                          value={metadata.colorPalette.brightness || ""}
                          onValueChange={(value) => setMetadata(prev => prev ? {
                            ...prev,
                            colorPalette: { ...prev.colorPalette!, brightness: value as "light" | "dark" | "high-contrast" }
                          } : null)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="light">Light</SelectItem>
                            <SelectItem value="dark">Dark</SelectItem>
                            <SelectItem value="high-contrast">High Contrast</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-sm text-muted-foreground">Dominant Colors</Label>
                      <div className="flex flex-wrap gap-2">
                        {metadata.colorPalette.dominantColors?.map((color, idx) => (
                          <Badge key={idx} variant="outline" className="gap-1">
                            {color}
                            <button
                              type="button"
                              onClick={() => setMetadata(prev => prev ? {
                                ...prev,
                                colorPalette: {
                                  ...prev.colorPalette!,
                                  dominantColors: prev.colorPalette?.dominantColors?.filter((_, i) => i !== idx) || []
                                }
                              } : null)}
                              className="ml-1 hover:text-destructive"
                            >
                              ×
                            </button>
                          </Badge>
                        ))}
                      </div>
                      <Input
                        placeholder="Add color and press Enter"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const value = e.currentTarget.value.trim();
                            if (value && !metadata.colorPalette?.dominantColors?.includes(value)) {
                              setMetadata(prev => prev ? {
                                ...prev,
                                colorPalette: {
                                  ...prev.colorPalette!,
                                  dominantColors: [...(prev.colorPalette?.dominantColors || []), value]
                                }
                              } : null);
                              e.currentTarget.value = '';
                            }
                          }
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Mood */}
                <div className="space-y-2">
                  <Label>Mood</Label>
                  <div className="flex flex-wrap gap-2">
                    {metadata.mood?.map((m, idx) => (
                      <Badge key={idx} variant="secondary" className="gap-1">
                        {m}
                        <button
                          type="button"
                          onClick={() => setMetadata(prev => prev ? {
                            ...prev,
                            mood: prev.mood?.filter((_, i) => i !== idx) || []
                          } : null)}
                          className="ml-1 hover:text-destructive"
                        >
                          ×
                        </button>
                      </Badge>
                    ))}
                  </div>
                  <Select
                    value=""
                    onValueChange={(value) => {
                      if (value && !metadata.mood?.includes(value)) {
                        setMetadata(prev => prev ? {
                          ...prev,
                          mood: [...(prev.mood || []), value]
                        } : null);
                      }
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Add mood" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="joyful">Joyful</SelectItem>
                      <SelectItem value="serene">Serene</SelectItem>
                      <SelectItem value="melancholic">Melancholic</SelectItem>
                      <SelectItem value="dramatic">Dramatic</SelectItem>
                      <SelectItem value="mysterious">Mysterious</SelectItem>
                      <SelectItem value="playful">Playful</SelectItem>
                      <SelectItem value="somber">Somber</SelectItem>
                      <SelectItem value="romantic">Romantic</SelectItem>
                      <SelectItem value="tense">Tense</SelectItem>
                      <SelectItem value="peaceful">Peaceful</SelectItem>
                      <SelectItem value="energetic">Energetic</SelectItem>
                      <SelectItem value="contemplative">Contemplative</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Medium */}
                <div className="space-y-2">
                  <Label htmlFor="medium">Medium</Label>
                  <Input
                    id="medium"
                    value={metadata.medium || ""}
                    onChange={(e) => setMetadata(prev => prev ? { ...prev, medium: e.target.value } : null)}
                    placeholder="e.g., Oil on canvas"
                  />
                </div>
              </CardContent>
            </Card>
          )}

          <div className="flex gap-3">
            <Button type="button" variant="outline" className="flex-1" asChild>
              <Link to={`/artwork/${artwork.id}`} viewTransition>Cancel</Link>
            </Button>
            <Button type="submit" className="flex-1">
              Save Changes
            </Button>
          </div>
        </Form>

        {/* Extract Visual Metadata Section */}
        <Card className="mt-8">
          <CardHeader>
            <CardTitle className="font-serif">Extract Visual Metadata</CardTitle>
            <CardDescription>
              Automatically analyze the artwork image to extract visual properties like genre, color palette, mood, and more.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {analyzeError && (
              <div className="mb-4 bg-destructive/10 text-destructive text-sm p-3 rounded border border-destructive/20">
                {analyzeError}
              </div>
            )}

            {showExtractConfirm ? (
              <div className="p-3 bg-muted/50 rounded border border-border space-y-3">
                <p className="text-sm text-muted-foreground">
                  This artwork already has metadata. Extracting will overwrite the existing values.
                </p>
                <div className="flex gap-2">
                  <analyzeFetcher.Form method="post" className="flex-1">
                    <input type="hidden" name="intent" value="analyze" />
                    <Button
                      type="submit"
                      variant="default"
                      className="w-full"
                      disabled={isAnalyzing}
                    >
                      {isAnalyzing ? "Extracting..." : "Confirm Extract"}
                    </Button>
                  </analyzeFetcher.Form>
                  <Button
                    variant="outline"
                    onClick={() => setShowExtractConfirm(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : hasMetadata ? (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => setShowExtractConfirm(true)}
              >
                <ScanSearch className="w-4 h-4 mr-2" />
                Extract Visual Metadata
              </Button>
            ) : (
              <analyzeFetcher.Form method="post">
                <input type="hidden" name="intent" value="analyze" />
                <Button
                  type="submit"
                  variant="outline"
                  className="w-full"
                  disabled={isAnalyzing}
                >
                  <ScanSearch className="w-4 h-4 mr-2" />
                  {isAnalyzing ? "Extracting..." : "Extract Visual Metadata"}
                </Button>
              </analyzeFetcher.Form>
            )}
          </CardContent>
        </Card>
      </main>
    </Layout>
  );
}
