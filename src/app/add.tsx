import { router, useLocalSearchParams } from "expo-router";
import { AddForm } from "../ui/AddForm";

/** The Add sheet. */
export default function Add() {
  const { voice, prefill } = useLocalSearchParams<{ voice?: string; prefill?: string }>();
  return <AddForm prefill={prefill} voice={!!voice} onDone={() => router.back()} />;
}
